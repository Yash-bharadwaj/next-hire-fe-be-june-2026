import { TemplatesPage } from "@/components/automation/TemplatesPage";

/** Settings > Extensibility > Mapping Builder: links the fields of another system to ours, in both directions. */
const MappingBuilder = () => (
  <TemplatesPage
    title="Mapping Builder"
    description="Link the fields of a source to those of a target"
    noun="mapping"
    kinds={["import", "mapping"]}
  />
);

export default MappingBuilder;
