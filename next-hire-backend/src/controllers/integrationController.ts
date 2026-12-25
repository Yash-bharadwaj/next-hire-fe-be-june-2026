import { Response } from "express";
import { findOperation, inputsOf, nameOfField, operationsOf } from "../automations/calls";
import { isModule } from "../automations/catalogue";
import { readValues } from "../automations/connectionInput";
import { testConnection, testOperation, testService } from "../automations/connectionTest";
import { INTEGRATION_CATEGORIES } from "../automations/integrations";
import { listIntegrations, SERVICES } from "../automations/integrationStates";
import { suggestMapping } from "../automations/mappings/suggest";
import { AuthRequest } from "../middleware/auth";
import { asyncHandler, createError } from "../middleware/errorHandler";
import { AutomationConnection } from "../models";

export const getIntegrations = asyncHandler(async (req: AuthRequest, res: Response) => {
  const integrations = await listIntegrations(req.user!.userId);
  res.json({ success: true, data: { categories: INTEGRATION_CATEGORIES, integrations } });
});

/** A test that fails is still a good answer: it says what is wrong. */
export const testOneConnection = asyncHandler(async (req: AuthRequest, res: Response) => {
  const connection = (await AutomationConnection.findByPk(req.params.id))!;
  const { operation: key, values, event_type: event } = req.body ?? {};
  if (operationsOf(connection).length > 0) {
    const operation = findOperation(connection, key);
    if (!operation) throw createError("Choose what to try", 400);
    const typed = readValues(operation, values, (text) => text.slice(0, 5000));
    return res.json({ success: true, data: { test: await testOperation(connection, operation, typed) } });
  }
  res.json({ success: true, data: { test: await testConnection(connection, event ? String(event) : undefined) } });
});

/** For each field of an operation the detail of our record that most likely goes there. */
export const suggestValues = asyncHandler(async (req: AuthRequest, res: Response) => {
  const connection = (await AutomationConnection.findByPk(req.params.id))!;
  const operation = findOperation(connection, req.body.operation);
  const module = String(req.body.module);
  if (!operation || !isModule(module)) throw createError("Choose an action and an event", 400);
  const inputs = inputsOf(operation);
  // By their name in the other system first, and otherwise by what people call them.
  const suggest = (nameIt: (field: (typeof inputs)[number]) => string) =>
    suggestMapping(module, { list: "", fields: inputs.map((field) => ({ path: nameIt(field), type: "text" })) });
  const [byName, byLabel] = [suggest(({ name }) => name), suggest(nameOfField)];
  const values = Object.fromEntries(
    inputs.flatMap(({ key }, index) => {
      const text = byName[index].text || byLabel[index].text;
      return text ? [[key, text]] : [];
    }),
  );
  res.json({ success: true, data: { values } });
});

export const testOneService = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { key } = req.params;
  if (!Object.prototype.hasOwnProperty.call(SERVICES, key)) throw createError("There is nothing to test here", 400);
  res.json({
    success: true,
    data: { test: await testService(key, req.user!.userId, SERVICES[key].isSetUp()) },
  });
});
