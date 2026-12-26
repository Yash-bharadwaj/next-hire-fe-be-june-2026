import * as cdk from 'aws-cdk-lib/core';
import { Construct } from 'constructs';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as rds from 'aws-cdk-lib/aws-rds';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as apprunner from 'aws-cdk-lib/aws-apprunner';
import * as amplify from 'aws-cdk-lib/aws-amplify';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as lambda from 'aws-cdk-lib/aws-lambda';

const GITHUB_REPO_URL = 'https://github.com/Yash-bharadwaj/next-hire-fe-be-june-2026';
const GITHUB_BRANCH = 'main';

// AWS::AppRunner::Connection is not a CloudFormation resource type - it can
// only be created via the CLI/console (`aws apprunner create-connection`).
// This connection was created out-of-band; CDK just references its ARN.
const APP_RUNNER_GITHUB_CONNECTION_ARN =
  'arn:aws:apprunner:us-east-1:736375071569:connection/next-hire-github-connection/e1ab8cf782f4457897f546f0e604246b';

export class InfrastructureStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // ------------------------------------------------------------------
    // Networking: reuse the account's default VPC. With `privateDatabase` the
    // database only accepts connections from the backend, which then joins the
    // VPC through a connector. Without it, a password and TLS protect it.
    // ------------------------------------------------------------------
    const vpc = ec2.Vpc.fromLookup(this, 'DefaultVpc', { isDefault: true });

    // Two later steps, each with a switch in cdk.json. Turning them on changes the
    // database and the running server, so read "Later steps" in the README first.
    const isOn = (name: string) => [true, 'true'].includes(this.node.tryGetContext(name));
    const hasPrivateDatabase = isOn('privateDatabase');
    const hasSecretsKey = isOn('separateSecretsKey');
    // Where people open the app, and who its emails come from. Both are in cdk.json, see "The domain" in the README.
    // The address can't be read from FrontendApp, which itself needs the address of the backend.
    const appUrl: string = this.node.getContext('appUrl');
    const senderAddress: string = this.node.getContext('senderAddress');
    const network = hasPrivateDatabase ? this.connectBackendToVpc(vpc) : undefined;

    const dbSecurityGroup = new ec2.SecurityGroup(this, 'DbSecurityGroup', {
      vpc,
      // Out of date, but AWS replaces the whole group when this text changes.
      description: 'Next Hire RDS Postgres - allows TLS connections from anywhere',
      allowAllOutbound: true,
    });
    if (network) {
      dbSecurityGroup.addIngressRule(
        network.securityGroup,
        ec2.Port.tcp(5432),
        'Postgres from the backend (TLS enforced via parameter group)'
      );
    } else {
      dbSecurityGroup.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(5432), 'Postgres (TLS enforced via parameter group)');
    }

    // ------------------------------------------------------------------
    // RDS PostgreSQL (free-tier eligible db.t4g.micro)
    // ------------------------------------------------------------------
    const postgresEngine = rds.DatabaseInstanceEngine.postgres({
      version: rds.PostgresEngineVersion.VER_16,
    });

    const dbParameterGroup = new rds.ParameterGroup(this, 'DbParameterGroup', {
      engine: postgresEngine,
      description: 'Next Hire - enforce SSL connections',
      parameters: {
        'rds.force_ssl': '1',
      },
    });

    const database = new rds.DatabaseInstance(this, 'Database', {
      engine: postgresEngine,
      instanceType: ec2.InstanceType.of(ec2.InstanceClass.BURSTABLE4_GRAVITON, ec2.InstanceSize.MICRO),
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      securityGroups: [dbSecurityGroup],
      publiclyAccessible: !hasPrivateDatabase,
      databaseName: 'nexthire',
      credentials: rds.Credentials.fromGeneratedSecret('nexthire_admin', {
        secretName: 'nexthire/db-credentials',
      }),
      allocatedStorage: 20,
      storageType: rds.StorageType.GP3,
      parameterGroup: dbParameterGroup,
      backupRetention: cdk.Duration.days(hasPrivateDatabase ? 7 : 1),
      deleteAutomatedBackups: true,
      removalPolicy: cdk.RemovalPolicy.SNAPSHOT,
    });
    const dbSecret = database.secret!;

    // ------------------------------------------------------------------
    // Application secrets
    // ------------------------------------------------------------------
    const jwtSecret = new secretsmanager.Secret(this, 'JwtSecret', {
      secretName: 'nexthire/jwt-secret',
      generateSecretString: {
        secretStringTemplate: '{}',
        generateStringKey: 'value',
        excludePunctuation: true,
        passwordLength: 64,
      },
    });

    const jwtRefreshSecret = new secretsmanager.Secret(this, 'JwtRefreshSecret', {
      secretName: 'nexthire/jwt-refresh-secret',
      generateSecretString: {
        secretStringTemplate: '{}',
        generateStringKey: 'value',
        excludePunctuation: true,
        passwordLength: 64,
      },
    });

    const resendApiKeySecret = new secretsmanager.Secret(this, 'ResendApiKeySecret', {
      secretName: 'nexthire/resend-api-key',
      secretStringValue: cdk.SecretValue.unsafePlainText(process.env.RESEND_API_KEY || 'placeholder'),
    });

    // Created out-of-band via the CLI:
    // `aws secretsmanager create-secret --name nexthire/gemini-api-key --secret-string '<key>'`
    // (kept out of the CFN template so the key never ends up in cdk.out).
    const geminiApiKeySecret = secretsmanager.Secret.fromSecretNameV2(
      this,
      'GeminiApiKeySecret',
      'nexthire/gemini-api-key'
    );

    // The Google project for signing in to Google Calendar. Its ID is no secret and
    // stands in cdk.json. The secret is created out-of-band like the one above, as
    // `nexthire/google-client-secret`, before the ID is filled in there.
    const googleClientId: string = this.node.tryGetContext('googleClientId') || '';
    const googleClientSecret = googleClientId
      ? secretsmanager.Secret.fromSecretNameV2(this, 'GoogleClientSecret', 'nexthire/google-client-secret')
      : undefined;

    // Lets the clock below, and nobody else, wake the automations.
    const clockKeySecret = new secretsmanager.Secret(this, 'ClockKeySecret', {
      secretName: 'nexthire/automation-clock-key',
      generateSecretString: { excludePunctuation: true, passwordLength: 48 },
    });

    // Encrypts the keys and sign-ins that people store for their connections.
    // Without it they are encrypted with a key that follows from JWT_SECRET.
    // Whoever loses it has to enter every connection key again, so it stays
    // even when this stack is deleted.
    const secretsKeySecret = hasSecretsKey
      ? new secretsmanager.Secret(this, 'SecretsKeySecret', {
          secretName: 'nexthire/secrets-key',
          generateSecretString: { excludePunctuation: true, passwordLength: 64 },
          removalPolicy: cdk.RemovalPolicy.RETAIN,
        })
      : undefined;

    // ------------------------------------------------------------------
    // App Runner instance role - lets the running container read secrets
    // ------------------------------------------------------------------
    const appRunnerInstanceRole = new iam.Role(this, 'AppRunnerInstanceRole', {
      assumedBy: new iam.ServicePrincipal('tasks.apprunner.amazonaws.com'),
    });
    dbSecret.grantRead(appRunnerInstanceRole);
    jwtSecret.grantRead(appRunnerInstanceRole);
    jwtRefreshSecret.grantRead(appRunnerInstanceRole);
    resendApiKeySecret.grantRead(appRunnerInstanceRole);
    geminiApiKeySecret.grantRead(appRunnerInstanceRole);
    clockKeySecret.grantRead(appRunnerInstanceRole);
    googleClientSecret?.grantRead(appRunnerInstanceRole);
    secretsKeySecret?.grantRead(appRunnerInstanceRole);

    // Allow the backend to send OTP / password-reset emails via SES using
    // its instance role - no SMTP credentials to manage.
    appRunnerInstanceRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['ses:SendEmail', 'ses:SendRawEmail'],
        resources: [
          `arn:aws:ses:${this.region}:${this.account}:identity/*`,
        ],
      })
    );

    // ------------------------------------------------------------------
    // S3 bucket for AI-parsed resume / job description documents
    // ------------------------------------------------------------------
    const documentsBucket = new s3.Bucket(this, 'DocumentsBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });
    documentsBucket.grantReadWrite(appRunnerInstanceRole);

    // ------------------------------------------------------------------
    // App Runner service (backend)
    //
    // Bootstrap note: App Runner refuses to create a service whose
    // `connectionArn` points at a connection that hasn't completed the
    // GitHub handshake yet (PENDING_HANDSHAKE). So the very first deploy
    // is done with `-c enableBackendService=true` left OFF, which creates
    // everything except this service + its URL. After authorizing the
    // GitHubConnection in the App Runner console, redeploy with
    // `-c enableBackendService=true` (and persist that in cdk.json) to
    // create the service for good.
    // ------------------------------------------------------------------
    const enableBackendService = this.node.tryGetContext('enableBackendService') === true
      || this.node.tryGetContext('enableBackendService') === 'true';

    let backendServiceUrl: string | undefined;

    if (enableBackendService) {
      const backendService = new apprunner.CfnService(this, 'BackendService', {
        serviceName: 'next-hire-backend',
        sourceConfiguration: {
          autoDeploymentsEnabled: true,
          authenticationConfiguration: {
            connectionArn: APP_RUNNER_GITHUB_CONNECTION_ARN,
          },
          codeRepository: {
            repositoryUrl: GITHUB_REPO_URL,
            sourceCodeVersion: {
              type: 'BRANCH',
              value: GITHUB_BRANCH,
            },
            sourceDirectory: 'next-hire-backend',
            codeConfiguration: {
              configurationSource: 'API',
              codeConfigurationValues: {
                runtime: 'NODEJS_22',
                buildCommand: 'npm ci && npm run build',
                startCommand: 'npm run start',
                port: '5001',
                runtimeEnvironmentVariables: [
                  { name: 'NODE_ENV', value: 'production' },
                  { name: 'API_VERSION', value: 'v1' },
                  { name: 'DB_HOST', value: database.dbInstanceEndpointAddress },
                  { name: 'DB_PORT', value: database.dbInstanceEndpointPort },
                  { name: 'DB_NAME', value: 'nexthire' },
                  { name: 'EMAIL_PROVIDER', value: 'ses' },
                  { name: 'SES_REGION', value: this.region },
                  { name: 'FROM_EMAIL', value: senderAddress },
                  { name: 'FROM_NAME', value: 'The Next Hire' },
                  { name: 'FRONTEND_URL', value: appUrl },
                  { name: 'STORAGE_PROVIDER', value: 's3' },
                  ...(googleClientId ? [{ name: 'GOOGLE_CLIENT_ID', value: googleClientId }] : []),
                  { name: 'DOCUMENTS_BUCKET', value: documentsBucket.bucketName },
                ],
                runtimeEnvironmentSecrets: [
                  { name: 'DB_USERNAME', value: `${dbSecret.secretArn}:username::` },
                  { name: 'DB_PASSWORD', value: `${dbSecret.secretArn}:password::` },
                  { name: 'JWT_SECRET', value: `${jwtSecret.secretArn}:value::` },
                  { name: 'JWT_REFRESH_SECRET', value: `${jwtRefreshSecret.secretArn}:value::` },
                  { name: 'RESEND_API_KEY', value: resendApiKeySecret.secretArn },
                  { name: 'GEMINI_API_KEY', value: geminiApiKeySecret.secretArn },
                  { name: 'AUTOMATION_CLOCK_KEY', value: clockKeySecret.secretArn },
                  ...(googleClientSecret ? [{ name: 'GOOGLE_CLIENT_SECRET', value: googleClientSecret.secretArn }] : []),
                  ...(secretsKeySecret ? [{ name: 'SECRETS_KEY', value: secretsKeySecret.secretArn }] : []),
                ],
              },
            },
          },
        },
        instanceConfiguration: {
          cpu: '0.25 vCPU',
          memory: '0.5 GB',
          instanceRoleArn: appRunnerInstanceRole.roleArn,
        },
        ...(network && {
          networkConfiguration: {
            egressConfiguration: {
              egressType: 'VPC',
              vpcConnectorArn: network.connector.attrVpcConnectorArn,
            },
          },
        }),
        healthCheckConfiguration: {
          protocol: 'HTTP',
          path: '/health',
          interval: 10,
          timeout: 5,
          healthyThreshold: 1,
          unhealthyThreshold: 5,
        },
      });
      // A server that starts before it may read its secrets, or before it reaches
      // the database, fails and takes the whole deployment back.
      backendService.node.addDependency(appRunnerInstanceRole);
      if (network) backendService.node.addDependency(network.connector, dbSecurityGroup, ...network.routes);
      backendServiceUrl = `https://${backendService.attrServiceUrl}`;

      new cdk.CfnOutput(this, 'BackendServiceUrl', {
        value: backendServiceUrl,
        description: 'App Runner backend base URL',
      });

      // ----------------------------------------------------------------
      // Clock: App Runner only gives the server computing time while it
      // answers a request. This calls it every few minutes, so that events
      // about time, waits and retries also run when nobody uses the app.
      // The answer comes once all that was due is done. Each call costs at
      // least a minute of computing time, so every minute would cost about
      // five times as much.
      // ----------------------------------------------------------------
      const clock = new lambda.Function(this, 'AutomationClock', {
        runtime: lambda.Runtime.NODEJS_22_X,
        architecture: lambda.Architecture.ARM_64,
        handler: 'index.handler',
        timeout: cdk.Duration.seconds(58),
        memorySize: 128,
        environment: {
          CLOCK_URL: `${backendServiceUrl}/api/v1/automation-clock`,
          CLOCK_KEY_ARN: clockKeySecret.secretArn,
        },
        code: lambda.Code.fromInline(`
const { SecretsManagerClient, GetSecretValueCommand } = require('@aws-sdk/client-secrets-manager');
let key;
exports.handler = async () => {
  key ??= (await new SecretsManagerClient({}).send(new GetSecretValueCommand({ SecretId: process.env.CLOCK_KEY_ARN }))).SecretString;
  const reply = await fetch(process.env.CLOCK_URL, { method: 'POST', headers: { 'x-clock-key': key } });
  if (!reply.ok) {
    key = undefined;
    throw new Error('The backend answered ' + reply.status);
  }
};`),
      });
      clockKeySecret.grantRead(clock);
      new events.Rule(this, 'ClockRule', {
        description: 'Runs the events that are due',
        schedule: events.Schedule.rate(cdk.Duration.minutes(5)),
        // The next call comes anyway.
        targets: [new targets.LambdaFunction(clock, { retryAttempts: 0 })],
      });
    }

    // ------------------------------------------------------------------
    // Amplify Hosting (frontend)
    //
    // AWS::Amplify::App requires a GitHub auth token (accessToken or
    // oauthToken) up front when `repository` is set. The token is stored
    // in Secrets Manager (created out-of-band via the CLI:
    // `aws secretsmanager create-secret --name nexthire/github-token ...`)
    // and referenced here via a CloudFormation dynamic reference, so this
    // resource is always defined - a `cdk deploy` that forgets a CLI flag
    // can never accidentally delete the frontend app.
    // ------------------------------------------------------------------
    const githubTokenSecret = secretsmanager.Secret.fromSecretNameV2(
      this,
      'GitHubTokenSecret',
      'nexthire/github-token'
    );

    const amplifyApp = new amplify.CfnApp(this, 'FrontendApp', {
      name: 'next-hire-frontend',
      repository: GITHUB_REPO_URL,
      accessToken: githubTokenSecret.secretValue.unsafeUnwrap(),
      environmentVariables: [
        { name: 'AMPLIFY_MONOREPO_APP_ROOT', value: 'next-hire-frontend' },
        ...(backendServiceUrl ? [{ name: 'VITE_API_BASE_URL', value: backendServiceUrl }] : []),
      ],
      customRules: [
        {
          // Pages of the app: every address that isn't a file. A missing file stays a 404.
          source: '</^[^.]+$|\\.(?!(css|gif|ico|jpg|js|json|map|pdf|png|svg|ttf|txt|webp|woff|woff2)$)([^.]+$)/>',
          target: '/index.html',
          status: '200',
        },
      ],
    });

    const amplifyBranch = new amplify.CfnBranch(this, 'FrontendBranch', {
      appId: amplifyApp.attrAppId,
      branchName: GITHUB_BRANCH,
      enableAutoBuild: true,
      environmentVariables: backendServiceUrl
        ? [{ name: 'VITE_API_BASE_URL', value: backendServiceUrl }]
        : [],
    });
    amplifyBranch.addDependency(amplifyApp);

    new cdk.CfnOutput(this, 'FrontendUrl', {
      value: `https://${GITHUB_BRANCH}.${amplifyApp.attrDefaultDomain}`,
      description: 'Amplify frontend URL',
    });

    // ------------------------------------------------------------------
    // Outputs
    // ------------------------------------------------------------------
    new cdk.CfnOutput(this, 'DatabaseEndpoint', {
      value: database.dbInstanceEndpointAddress,
      description: 'RDS Postgres endpoint',
    });
    new cdk.CfnOutput(this, 'DatabaseSecretArn', {
      value: dbSecret.secretArn,
      description: 'Secrets Manager ARN for DB credentials',
    });
    new cdk.CfnOutput(this, 'DocumentsBucketName', {
      value: documentsBucket.bucketName,
      description: 'S3 bucket for AI-parsed resume / job description documents',
    });
    new cdk.CfnOutput(this, 'GitHubConnectionArn', {
      value: APP_RUNNER_GITHUB_CONNECTION_ARN,
      description: 'App Runner GitHub connection - must be authorized in the console (PENDING_HANDSHAKE -> AVAILABLE)',
    });
  }

  /**
   * The backend sends all its traffic through the VPC once it is connected, so
   * its subnets need a NAT gateway to still reach Gemini and SES. This is the
   * running cost of a private database (about $37 a month).
   */
  private connectBackendToVpc(vpc: ec2.IVpc) {
    const natAddress = new ec2.CfnEIP(this, 'NatAddress', { domain: 'vpc' });
    const natGateway = new ec2.CfnNatGateway(this, 'NatGateway', {
      subnetId: vpc.publicSubnets[0].subnetId,
      allocationId: natAddress.attrAllocationId,
    });
    const backendRouteTable = new ec2.CfnRouteTable(this, 'BackendRouteTable', { vpcId: vpc.vpcId });
    const internetRoute = new ec2.CfnRoute(this, 'BackendInternetRoute', {
      routeTableId: backendRouteTable.ref,
      destinationCidrBlock: '0.0.0.0/0',
      natGatewayId: natGateway.ref,
    });
    // App Runner can't use the zone with ID use1-az3. Zone names map to IDs
    // differently in each account, so change a name here if AWS rejects it.
    const routes: Construct[] = [internetRoute];
    const backendSubnets = [
      { availabilityZone: 'us-east-1a', cidrBlock: '172.31.96.0/24' },
      { availabilityZone: 'us-east-1b', cidrBlock: '172.31.97.0/24' },
    ].map((subnetProps, index) => {
      const subnet = new ec2.CfnSubnet(this, `BackendSubnet${index + 1}`, { vpcId: vpc.vpcId, ...subnetProps });
      routes.push(
        new ec2.CfnSubnetRouteTableAssociation(this, `BackendSubnetRoute${index + 1}`, {
          subnetId: subnet.ref,
          routeTableId: backendRouteTable.ref,
        })
      );
      return subnet;
    });
    // Free, and keeps document uploads off the NAT gateway.
    new ec2.CfnVPCEndpoint(this, 'S3Endpoint', {
      vpcId: vpc.vpcId,
      serviceName: `com.amazonaws.${this.region}.s3`,
      vpcEndpointType: 'Gateway',
      routeTableIds: [backendRouteTable.ref],
    });

    const securityGroup = new ec2.SecurityGroup(this, 'BackendSecurityGroup', {
      vpc,
      description: 'Next Hire backend (App Runner)',
      allowAllOutbound: true,
    });
    const connector = new apprunner.CfnVpcConnector(this, 'BackendVpcConnector', {
      vpcConnectorName: 'next-hire-backend',
      subnets: backendSubnets.map((subnet) => subnet.ref),
      securityGroups: [securityGroup.securityGroupId],
    });
    return { securityGroup, connector, routes };
  }
}
