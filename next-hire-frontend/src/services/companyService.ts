import { apiClient } from "@/lib/api";
import { read } from "@/services/automationService";

/** A company that uses the app, as whoever runs the app sees it. */
export interface Company {
  id: string;
  name: string;
  /** The one that runs the app. */
  is_host: boolean;
  created_at: string;
  owner: { id: string; name: string; is_active: boolean } | null;
  people: { id: string; name: string; email: string; is_active: boolean }[];
  has_own_key: boolean;
  may_use_our_key: boolean;
  /** What our key may cost it in a month, in dollars. Null: no limit. */
  our_key_limit: number | null;
  /** What our key has cost it this month. */
  our_key_cost: number;
}

export interface CompanyInput {
  name: string;
  owner_id: string | null;
  may_use_our_key: boolean;
  our_key_limit: number | null;
}

export const companyService = {
  list: async () => (await read(apiClient.get<{ companies: Company[] }>("/companies"))).companies,
  update: (id: string, input: CompanyInput) => apiClient.put(`/companies/${id}`, input),
  addPerson: (id: string, user_id: string) => apiClient.post(`/companies/${id}/people`, { user_id }),
};
