import { TemplatesPage } from "@/components/automation/TemplatesPage";

/** Settings > Extensibility > Mapping Builder: our details under the names that other systems expect. */
const MappingBuilder = () => (
  <TemplatesPage
    title="Mapping Builder"
    description="Send your details under the names that another system expects"
    kinds={["mapping"]}
  />
);

export default MappingBuilder;
