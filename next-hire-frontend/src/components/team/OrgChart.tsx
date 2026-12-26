import { useEffect, useMemo, useRef } from "react";
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  Controls,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useStore,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { departmentTone, OrgCard, type Moving, type OrgCardProps } from "@/components/team/OrgCard";
import { CARD_HEIGHT, CARD_WIDTH, layOutOrg } from "@/lib/orgLayout";
import { lineTo } from "@/lib/team";
import { cn } from "@/lib/utils";
import type { Member } from "@/services/teamService";

type CardNode = Node<OrgCardProps, "person">;
type LineEdge = Edge<{ path: string; isMarked: boolean }, "line">;

const HIDDEN_HANDLE = "pointer-events-none !h-px !min-h-0 !w-px !min-w-0 !border-0 !bg-transparent";

const PersonNode = ({ data }: NodeProps<CardNode>) => (
  <>
    <Handle type="target" position={Position.Top} isConnectable={false} className={HIDDEN_HANDLE} />
    {/* The canvas moves when its background is dragged, not when a card is. */}
    <OrgCard {...data} className={cn("pointer-events-auto", data.move && "nopan")} />
    <Handle type="source" position={Position.Bottom} isConnectable={false} className={HIDDEN_HANDLE} />
  </>
);

const LineBetween = ({ id, data }: EdgeProps<LineEdge>) => (
  <BaseEdge
    id={id}
    path={data?.path ?? ""}
    style={data?.isMarked ? { stroke: "hsl(var(--primary))", strokeWidth: 2 } : { stroke: "#cbd5e1", strokeWidth: 1.5 }}
  />
);

const NODE_TYPES = { person: PersonNode };
const EDGE_TYPES = { line: LineBetween };
/** Cards stay readable: of a chart that is too wide for this, the top shows first. */
export const SMALLEST_AT_FIRST = 0.7;
export const MARGIN = 32;

interface OrgChartProps {
  /** Everyone who is here. */
  people: Member[];
  /** Whoever is at the top of the chart. */
  tops: Member[];
  departmentIds: string[];
  open: ReadonlySet<string>;
  selectedId: string | null;
  /** Someone to bring into view, or null for the top. Another object each time it is asked for. */
  focus: { id: string | null };
  isDimmed: (person: Member) => boolean;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  move?: Moving;
}

const Canvas = ({
  people,
  tops,
  departmentIds,
  open,
  selectedId,
  focus,
  isDimmed,
  onSelect,
  onToggle,
  move,
}: OrgChartProps) => {
  const { getViewport, setViewport, setCenter, getZoom } = useReactFlow();
  const width = useStore((state) => state.width);
  const height = useStore((state) => state.height);
  const isReady = width > 0 && height > 0;

  const teams = useMemo(() => {
    const byManager = new Map<string, Member[]>();
    for (const one of people) {
      if (one.manager) byManager.set(one.manager.id, [...(byManager.get(one.manager.id) ?? []), one]);
    }
    return byManager;
  }, [people]);
  const layout = useMemo(
    () =>
      layOutOrg(
        tops.map(({ id }) => id),
        (id) => (open.has(id) ? (teams.get(id) ?? []).map((one) => one.id) : []),
      ),
    [tops, teams, open],
  );
  const marked = useMemo(
    () => new Set(selectedId ? lineTo(selectedId, people).map(({ id }) => id) : []),
    [selectedId, people],
  );

  // Opening a team makes the chart wider. The card that was clicked stays where it is.
  const clicked = useRef<{ id: string; x: number; y: number } | null>(null);
  const toggle = (id: string, { x, y }: { x: number; y: number }) => {
    clicked.current = { id, x, y };
    onToggle(id);
  };
  useEffect(() => {
    const before = clicked.current;
    const after = before && layout.positions.get(before.id);
    clicked.current = null;
    if (!after) return;
    const { x, y, zoom } = getViewport();
    const kept = { x: x + (before.x - after.x) * zoom, y: y + (before.y - after.y) * zoom, zoom };
    setViewport(kept);
    // A team that opens near the bottom would stay out of sight.
    const tooLow = after.y * zoom + kept.y - height / 3;
    if (open.has(before.id) && tooLow > 0) setViewport({ ...kept, y: kept.y - tooLow }, { duration: 300 });
    // Only when cards have moved, not when the window has another size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout]);

  const nodes: CardNode[] = people.flatMap((person) => {
    const position = layout.positions.get(person.id);
    if (!position) return [];
    return {
      id: person.id,
      type: "person" as const,
      position,
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      data: {
        person,
        tone: departmentTone(person.department?.id, departmentIds),
        isSelected: person.id === selectedId,
        isDimmed: isDimmed(person),
        isOpen: open.has(person.id),
        onSelect: () => onSelect(person.id),
        onToggle: teams.has(person.id) ? () => toggle(person.id, position) : undefined,
        move,
      },
    };
  });
  const edges: LineEdge[] = layout.lines.map(({ from, to, path }) => {
    const isMarked = marked.has(from) && marked.has(to);
    return {
      id: `${from}-${to}`,
      source: from,
      target: to,
      type: "line" as const,
      zIndex: isMarked ? 1 : 0,
      data: { path, isMarked },
    };
  });

  useEffect(() => {
    if (!isReady) return;
    const position = focus.id && layout.positions.get(focus.id);
    if (position) {
      setCenter(position.x + CARD_WIDTH / 2, position.y + CARD_HEIGHT / 2, {
        zoom: Math.max(0.8, Math.min(1, getZoom())),
        duration: 400,
      });
    } else if (!focus.id) {
      const places = [...layout.positions.values()];
      const right = layout.width;
      const bottom = Math.max(...places.map(({ y }) => y)) + CARD_HEIGHT;
      const fitting = Math.min(1, (width - 2 * MARGIN) / right, (height - 2 * MARGIN) / bottom);
      const zoom = Math.max(SMALLEST_AT_FIRST, fitting);
      const top = layout.positions.get(tops[0]?.id);
      const middle = right * zoom <= width || !top ? right / 2 : top.x + CARD_WIDTH / 2;
      setViewport({ x: width / 2 - middle * zoom, y: MARGIN, zoom });
    }
    // Opening a team must not move what someone is looking at.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady, focus]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={NODE_TYPES}
      edgeTypes={EDGE_TYPES}
      nodesDraggable={false}
      nodesConnectable={false}
      nodesFocusable={false}
      edgesFocusable={false}
      elementsSelectable={false}
      minZoom={0.15}
      maxZoom={1.5}
      zoomOnDoubleClick={false}
      aria-label="Org hierarchy"
    >
      <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#d8dee6" />
      <Controls showInteractive={false} fitViewOptions={{ padding: 0.05, maxZoom: 1 }} />
    </ReactFlow>
  );
};

/** The org hierarchy as a chart to move around in. */
export const OrgChart = (props: OrgChartProps) => (
  <ReactFlowProvider>
    <Canvas {...props} />
  </ReactFlowProvider>
);
