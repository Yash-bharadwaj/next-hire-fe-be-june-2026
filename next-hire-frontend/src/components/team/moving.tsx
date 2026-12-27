import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from "@dnd-kit/core";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { cn } from "@/lib/utils";
import type { Member } from "@/services/teamService";

/** The free part of the chart: whoever is dropped there leads a team of their own. */
const TOP = "top";

interface Moving {
  /** The person being moved right now. */
  person: Member | null;
  /** Who can't become their manager: themselves, their manager and everyone below them. */
  notUnder: ReadonlySet<string>;
}
/** Left out for whoever may only look. */
const MovingContext = createContext<Moving | null>(null);

/**
 * What is seen under the pointer, the innermost first. Going by positions alone
 * would also find a card that the chart has moved out of sight.
 */
const underPointer: CollisionDetection = ({ pointerCoordinates, droppableContainers }) => {
  const seen = pointerCoordinates && document.elementFromPoint(pointerCoordinates.x, pointerCoordinates.y);
  return droppableContainers
    .filter(({ node }) => seen && node.current?.contains(seen))
    .sort((one, other) => (one.node.current!.contains(other.node.current) ? 1 : -1))
    .map(({ id }) => ({ id }));
};

interface MovePeopleProps {
  people: Member[];
  mayMove: boolean;
  notUnder: (person: Member) => ReadonlySet<string>;
  onMove: (person: Member, manager: Member) => void;
  onPutOnTop: (person: Member) => void;
  children: ReactNode;
}

/** Everything in here can be dragged onto a manager: with the mouse, or by holding a finger on it. */
export const MovePeople = ({ people, mayMove, notUnder, onMove, onPutOnTop, children }: MovePeopleProps) => {
  const [person, setPerson] = useState<Member | null>(null);
  // A click still opens someone, and a phone still scrolls.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );
  const moving = useMemo(() => ({ person, notUnder: new Set(person ? notUnder(person) : []) }), [person, notUnder]);
  const find = (id: unknown) => people.find((one) => one.id === id);

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setPerson(null);
    const moved = find(active.id);
    const manager = find(over?.id);
    if (moved && manager && ![moved.id, moved.manager?.id].includes(manager.id)) onMove(moved, manager);
    else if (moved && over?.id === TOP) onPutOnTop(moved);
  };

  if (!mayMove) return children;
  return (
    <MovingContext.Provider value={moving}>
      <DndContext
        sensors={sensors}
        collisionDetection={underPointer}
        onDragStart={({ active }) => setPerson(find(active.id) ?? null)}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setPerson(null)}
      >
        {children}
        <DragOverlay dropAnimation={null} className="pointer-events-none">
          {person && <PersonChip person={person} className="w-max cursor-grabbing shadow-lg" />}
        </DragOverlay>
      </DndContext>
    </MovingContext.Provider>
  );
};

/** Makes one person movable, and someone to drop others on. Does nothing for whoever may only look. */
export const useMovable = ({ id }: Member) => {
  const moving = useContext(MovingContext);
  const mayBeManager = !!moving && !moving.notUnder.has(id);
  const { setNodeRef: setDragged, listeners } = useDraggable({ id, disabled: !moving });
  // Also someone who can't be their manager: the page then says why.
  const { setNodeRef: setTarget, isOver } = useDroppable({ id, disabled: !moving });
  const ref = useCallback(
    (node: HTMLElement | null) => {
      setDragged(node);
      setTarget(node);
    },
    [setDragged, setTarget],
  );
  return {
    ref,
    listeners,
    isMovable: !!moving,
    isMoved: moving?.person?.id === id,
    /** Someone is being moved and can be dropped here. */
    isTarget: !!moving?.person && mayBeManager,
    isOver: isOver && mayBeManager,
  };
};

/** Where someone without a manager goes who leads a team of their own. */
export const TopArea = ({ className, children }: { className?: string; children: ReactNode }) => {
  const person = useContext(MovingContext)?.person;
  const { setNodeRef, isOver } = useDroppable({ id: TOP, disabled: !person || !!person.manager || person.reports > 0 });
  return (
    <div ref={setNodeRef} className={cn(className, isOver && "bg-primary/5")}>
      {children}
    </div>
  );
};

const PersonChip = ({ person, className }: { person: Member; className?: string }) => (
  <span className={cn("flex items-center gap-2 rounded-full border bg-card py-1 pl-1 pr-3 text-sm", className)}>
    <UserAvatar size="xs" name={person.name} src={person.profile_image_url} />
    {person.name}
  </span>
);

interface MovableChipProps {
  person: Member;
  isDimmed?: boolean;
  onSelect: () => void;
}

/** One person as a small chip. */
export const MovableChip = ({ person, isDimmed, onSelect }: MovableChipProps) => {
  const { ref, listeners, isMovable, isMoved, isTarget, isOver } = useMovable(person);
  return (
    <button
      ref={ref}
      type="button"
      {...listeners}
      onClick={onSelect}
      className={cn(
        "rounded-full shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        isMovable && "cursor-grab select-none active:cursor-grabbing",
        (isDimmed || isMoved) && "opacity-40",
      )}
    >
      <PersonChip
        person={person}
        className={cn(isTarget && "border-primary/50", isOver && "border-primary bg-primary/5 ring-2 ring-primary")}
      />
    </button>
  );
};
