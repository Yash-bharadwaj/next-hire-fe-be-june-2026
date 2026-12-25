import { Navigate, useParams } from "react-router-dom";
import { recordUrl } from "@/lib/automations";

/** Where the links in messages lead: "/dashboard/open/job/…" goes on to the page of that job. */
const OpenRecord = () => {
  const { module = "", id = "" } = useParams();
  return <Navigate to={recordUrl(module, id)} replace />;
};

export default OpenRecord;
