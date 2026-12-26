# Infrastructure of The Next Hire

One stack, `NextHireStack`: the database, the backend on App Runner, the frontend on Amplify, the documents, the secrets,
and the clock that runs events about time while nobody uses the app.

A push to `main` puts new code of the app live. It changes nothing here: that takes `npx cdk deploy`.

## Later steps

Two switches in `cdk.json` are off, because turning them on changes the database and the running server. Take a snapshot
of the database before either one, and turn them on one at a time.

* `privateDatabase`: closes the database to the internet, and keeps backups for 7 days instead of 1. Costs about $37 a
  month for the NAT gateway. AWS says that the longer backups may replace the database, so read a real change set first
  (`npx cdk deploy --no-execute`): with "Replacement: True" at the database, stop. The server can't reach the database
  while it moves into the network, for about 5 to 15 minutes.
* `separateSecretsKey`: encrypts the keys of connections with a key of their own. The server encrypts them again when it
  starts, and an older version can't read them after that, so there is no way back to one.

The `cdk.json` file tells the CDK Toolkit how to execute your app.

## The domain

`thenexthire.ai` is registered at GoDaddy, which also holds its DNS. The landing page (`thenexthire.ai` and `www`) is a
Framer site and has nothing to do with this stack.

* `app.thenexthire.ai` is the app. It is connected to the Amplify app outside this stack
  (`aws amplify create-domain-association`, only the prefix `app`). Once it opens, set `appUrl` in `cdk.json` to it and
  deploy, so that the links in emails lead there. The server accepts both addresses.
* Emails: `thenexthire.ai` is an identity in Amazon SES (us-east-1), with `mail.thenexthire.ai` for bounces. The domain
  tells receivers to refuse unsigned mail (DMARC `p=reject`), so set `senderAddress` only once SES shows DKIM as verified.

## Google Calendar

Recruiters can connect their Google Calendar once the app has a Google Cloud project: enable the Google Calendar API, and
create an OAuth client of the type "Web application" with the redirect URI
`<appUrl>/dashboard/connect/google`. Then store its secret with
`aws secretsmanager create-secret --name nexthire/google-client-secret --secret-string '<secret>'`, put its ID in
`googleClientId` in `cdk.json`, and deploy.

## Useful commands

* `npm run build`   compile typescript to js
* `npm run watch`   watch for changes and compile
* `npm run test`    perform the jest unit tests
* `npx cdk deploy`  deploy this stack to your default AWS account/region
* `npx cdk diff`    compare deployed stack with current state
* `npx cdk synth`   emits the synthesized CloudFormation template
