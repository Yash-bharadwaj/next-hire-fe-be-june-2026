import type { Transaction } from "sequelize";
import { BusinessPartner, BusinessPartnerContact, type Job } from "../models";
import { createError } from "../utils/appError";

type Given = Pick<Partial<Job>, "business_partner_id" | "client_contact_id">;

/**
 * What the client of a job decides: its name, which every list shows, and who can
 * be the contact. With another client, the contact of the old one goes.
 */
export const followClient = async (
  given: Given,
  before: Given = {},
  transaction?: Transaction,
): Promise<{ company_name?: string; client_contact_id?: string | null }> => {
  const clientId = given.business_partner_id ?? before.business_partner_id;
  const client = given.business_partner_id && (await BusinessPartner.findByPk(clientId, { transaction }));
  if (given.business_partner_id && !client) throw createError("Selected client was not found", 400);
  const name = client ? { company_name: client.name } : {};

  if (given.client_contact_id) {
    const contact = await BusinessPartnerContact.findByPk(given.client_contact_id, { transaction });
    if (!contact || contact.business_partner_id !== clientId) {
      throw createError("This contact doesn't work for the chosen client", 400);
    }
  }
  const isOtherClient = !!client && clientId !== before.business_partner_id;
  const leavesContact = isOtherClient && !!before.client_contact_id && given.client_contact_id === undefined;
  return { ...name, ...(leavesContact && { client_contact_id: null }) };
};
