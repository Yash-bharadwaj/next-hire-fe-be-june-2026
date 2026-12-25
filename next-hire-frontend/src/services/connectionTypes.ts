/** How a system knows who is calling. The key or password is sent apart from it, and never comes back. */
export interface SignIn {
  type: "none" | "header" | "query" | "bearer" | "basic" | "client";
  /** Of the header, or of the key in the address. */
  name?: string;
  username?: string;
  token_url?: string;
  client_id?: string;
  scope?: string;
}

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type FieldPlace = "path" | "query" | "header" | "body";
export type FieldKind = "text" | "number" | "yes_no" | "date" | "list";

/** One value of a call: always the same, or filled in by each automation. */
export interface OperationField {
  key: string;
  in: FieldPlace;
  /** "employee.first_name" is a field inside another. */
  name: string;
  /** What is always sent. Left out: the automation fills it in. */
  value?: unknown;
  label?: string;
  type?: FieldKind;
  required?: boolean;
  hint?: string;
  long?: boolean;
  change?: string;
}

/** Something that can be done in a connected system, such as "Create an employee". */
export interface Operation {
  key: string;
  name: string;
  method: Method;
  /** After the address of the system, such as "/employees/{id}". */
  path: string;
  format?: "form";
  fields: OperationField[];
  /** Where the details of its answer are, as a test found them. */
  answer?: string[];
  reaches_person?: boolean;
}
