import { IconButton } from "@/components/shared/IconButton";
import { getErrorMessage } from "@/lib/errors";
import { Field } from "@/components/shared/Field";
import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ChevronLeft,
  ChevronRight,
  Calendar,
  Plus,
  ChevronDown,
  ChevronUp,
  MoreHorizontal,
  Pencil,
  Trash2,
  CheckCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useConfirm } from "@/hooks/use-confirm";
import {
  calendarEventService,
  CalendarEvent as CalendarEventRecord,
  CalendarEventType,
  CalendarEventTaskType,
} from "@/services/calendarEventService";
import { KeepHeight } from "@/components/shared/KeepHeight";
import { EmptyState } from "@/components/shared/States";
import { RowsSkeleton } from "@/components/Skeletons";
import { toDayValue } from "@/lib/format";

const TASK_FILTER_OPTIONS: { value: CalendarEventTaskType | "all"; label: string }[] = [
  { value: "all", label: "All Tasks" },
  { value: "my-task", label: "My Tasks" },
  { value: "follow-up", label: "Follow Ups" },
];

export function OutlookCalendar() {
  const confirm = useConfirm();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [filterType, setFilterType] = useState<CalendarEventTaskType | "all">("all");

  const [events, setEvents] = useState<CalendarEventRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [showEventDialog, setShowEventDialog] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEventRecord | null>(null);
  const [eventForm, setEventForm] = useState({
    title: "",
    description: "",
    start_time: "09:00",
    end_time: "10:00",
    event_type: "meeting" as CalendarEventType,
    task_type: "my-task" as CalendarEventTaskType,
  });
  const [savingEvent, setSavingEvent] = useState(false);

  const currentDateStr = toDayValue(currentDate);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await calendarEventService.getEvents({ from: currentDateStr, to: currentDateStr });
      setEvents(res.data.events || []);
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't load calendar events"));
    } finally {
      setLoading(false);
    }
  }, [currentDateStr]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  const todaysEvents = filterType === "all" ? events : events.filter((e) => e.task_type === filterType);

  const getEventColor = (type: string) => {
    switch (type) {
      case "interview":
        return "bg-blue-100/80 border-l-4 border-blue-400 text-blue-800 backdrop-blur-sm";
      case "meeting":
        return "bg-purple-100/80 border-l-4 border-purple-400 text-purple-800 backdrop-blur-sm";
      case "screening":
        return "bg-green-100/80 border-l-4 border-green-400 text-green-800 backdrop-blur-sm";
      case "call":
        return "bg-yellow-100/80 border-l-4 border-yellow-400 text-yellow-800 backdrop-blur-sm";
      case "deadline":
        return "bg-red-100/80 border-l-4 border-red-400 text-red-800 backdrop-blur-sm";
      default:
        return "bg-muted/80 border-l-4 border-gray-400 text-foreground backdrop-blur-sm";
    }
  };

  const formatDate = (date: Date) => {
    return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  };

  // Relative-day hint shown next to the date, so it's unmistakable that
  // navigating actually changed which day's schedule is on screen.
  const relativeDayLabel = (date: Date) => {
    const diffDays = Math.round(
      (new Date(date.toDateString()).getTime() - new Date(new Date().toDateString()).getTime()) / (1000 * 60 * 60 * 24),
    );
    if (diffDays === 0) return "Today";
    if (diffDays === 1) return "Tomorrow";
    if (diffDays === -1) return "Yesterday";
    return null;
  };

  const navigateDay = (direction: "prev" | "next") => {
    setCurrentDate((prev) => {
      const newDate = new Date(prev);
      newDate.setDate(prev.getDate() + (direction === "prev" ? -1 : 1));
      return newDate;
    });
  };

  const goToToday = () => setCurrentDate(new Date());
  const isToday = () => currentDate.toDateString() === new Date().toDateString();

  // Office hours, stretched when something is planned earlier or later.
  const eventHours = todaysEvents.map((event) => parseInt(event.start_time));
  const firstHour = Math.min(8, ...eventHours);
  const lastHour = Math.max(18, ...eventHours);
  const timeSlots = Array.from({ length: lastHour - firstHour + 1 }, (_, index) => {
    const hour = firstHour + index;
    return {
      time12: `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`,
      timeKey: `${hour.toString().padStart(2, "0")}:00`,
      events: todaysEvents
        .filter((event) => parseInt(event.start_time) === hour)
        .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    };
  });

  const openNewEvent = (timeKey?: string) => {
    setEditingEvent(null);
    setEventForm({
      title: "",
      description: "",
      start_time: timeKey || "09:00",
      end_time: timeKey ? `${(parseInt(timeKey) + 1).toString().padStart(2, "0")}:00` : "10:00",
      event_type: "meeting",
      task_type: "my-task",
    });
    setShowEventDialog(true);
  };

  const openEditEvent = (event: CalendarEventRecord) => {
    setEditingEvent(event);
    setEventForm({
      title: event.title,
      description: event.description || "",
      start_time: event.start_time,
      end_time: event.end_time,
      event_type: event.event_type,
      task_type: event.task_type,
    });
    setShowEventDialog(true);
  };

  const handleSaveEvent = async () => {
    if (!eventForm.title.trim()) return;
    setSavingEvent(true);
    try {
      if (editingEvent) {
        await calendarEventService.updateEvent(editingEvent.id, eventForm);
        toast.success("Event updated");
      } else {
        await calendarEventService.createEvent({ ...eventForm, date: currentDateStr });
        toast.success("Event created");
      }
      setShowEventDialog(false);
      fetchEvents();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't save event"));
    } finally {
      setSavingEvent(false);
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    if (
      !(await confirm({
        title: "Delete this event?",
        description: "This action cannot be undone.",
        confirmText: "Delete",
        variant: "destructive",
      }))
    )
      return;
    try {
      await calendarEventService.deleteEvent(eventId);
      toast.success("Event deleted");
      fetchEvents();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't delete event"));
    }
  };

  const cycleStatus = async (event: CalendarEventRecord) => {
    const next = event.status === "pending" ? "confirmed" : event.status === "confirmed" ? "completed" : "pending";
    try {
      await calendarEventService.updateEvent(event.id, { status: next });
      fetchEvents();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't update status"));
    }
  };

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="gap-3 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2">
            <Calendar className="size-5 text-green-600" />
            Calendar
          </CardTitle>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center divide-x divide-border rounded-md border border-border">
              <IconButton
                label="Previous Day"
                icon={ChevronLeft}
                onClick={() => navigateDay("prev")}
                className="rounded-r-none"
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={goToToday}
                disabled={isToday()}
                className={`h-8 rounded-none px-3 text-xs font-medium transition-colors disabled:opacity-100 ${
                  isToday()
                    ? "bg-green-50 text-green-700"
                    : "text-muted-foreground hover:bg-surface hover:text-foreground"
                }`}
              >
                Today
              </Button>
              <IconButton
                label="Next Day"
                icon={ChevronRight}
                onClick={() => navigateDay("next")}
                className="rounded-l-none"
              />
            </div>

            <Button size="sm" onClick={() => openNewEvent()} className="h-8 px-3 text-xs">
              <Plus className="mr-1 size-4" />
              New
            </Button>

            <IconButton
              label={isCollapsed ? "Expand Calendar" : "Collapse Calendar"}
              icon={isCollapsed ? ChevronDown : ChevronUp}
              onClick={() => setIsCollapsed(!isCollapsed)}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            {formatDate(currentDate)}
            {relativeDayLabel(currentDate) && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                {relativeDayLabel(currentDate)}
              </span>
            )}
          </p>

          <div className="flex flex-wrap gap-2">
            {TASK_FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setFilterType(opt.value)}
                className={`whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  filterType === opt.value
                    ? "border-green-200 bg-green-50 text-green-700"
                    : "border-border bg-white text-muted-foreground hover:bg-surface"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>

      {!isCollapsed && (
        <CardContent className="flex flex-1 flex-col pt-0">
          <KeepHeight id="home-calendar" loading={loading}>
            {loading ? (
              <RowsSkeleton label="Loading calendar" />
            ) : todaysEvents.length === 0 ? (
              <EmptyState
                compact
                icon={Calendar}
                title={filterType === "all" ? "Nothing planned for this day" : "Nothing of this kind on this day"}
              />
            ) : (
              <div className="grid max-h-[30rem] flex-1 auto-rows-min divide-y divide-border overflow-y-auto rounded-lg border border-border">
                {timeSlots.map((slot) => (
                  <div key={slot.timeKey} className="grid grid-cols-[4rem_1fr] min-h-[52px]">
                    <div className="flex justify-end border-r border-border px-3 py-3 text-xs text-muted-foreground">
                      {slot.time12}
                    </div>
                    <div className="space-y-1.5 p-1.5">
                      {slot.events.length > 0 ? (
                        slot.events.map((event) => (
                          <div
                            key={event.id}
                            className={`flex min-h-10 items-center justify-between gap-2 rounded-md p-2 ${getEventColor(event.event_type)}`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-semibold">{event.title}</div>
                              <div className="text-xs opacity-75">
                                {event.start_time} - {event.end_time}
                              </div>
                            </div>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <IconButton
                                  label="Event Actions"
                                  icon={MoreHorizontal}
                                  size="icon-xs"
                                  className="shrink-0 opacity-70 hover:opacity-100"
                                />
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-44">
                                <DropdownMenuItem onClick={() => openEditEvent(event)} className="text-xs">
                                  <Pencil className="mr-2 size-4" />
                                  Edit
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => cycleStatus(event)} className="text-xs">
                                  <CheckCircle className="mr-2 size-4" />
                                  Mark as{" "}
                                  {event.status === "pending"
                                    ? "Confirmed"
                                    : event.status === "confirmed"
                                      ? "Completed"
                                      : "Pending"}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleDeleteEvent(event.id)}
                                  className="text-xs text-red-600"
                                >
                                  <Trash2 className="mr-2 size-4" />
                                  Delete
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        ))
                      ) : (
                        <button
                          onClick={() => openNewEvent(slot.timeKey)}
                          className="group flex h-full min-h-[44px] w-full items-center justify-center rounded-md transition-colors hover:bg-surface"
                          aria-label={`Add event at ${slot.time12}`}
                        >
                          <Plus className="size-4 text-muted-foreground/40 transition-colors group-hover:text-muted-foreground" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </KeepHeight>

          <div className="mt-3 text-center text-xs text-muted-foreground">
            {Intl.DateTimeFormat().resolvedOptions().timeZone}
          </div>
        </CardContent>
      )}

      <Dialog open={showEventDialog} onOpenChange={setShowEventDialog}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{editingEvent ? "Edit Event" : "Create Event"}</DialogTitle>
            <DialogDescription>Set a title, a time and what kind of event it is.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Field label="Title">
              <Input
                value={eventForm.title}
                onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })}
                placeholder="e.g. Technical Interview - Jane Doe"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Start Time">
                <Input
                  type="time"
                  value={eventForm.start_time}
                  onChange={(e) => setEventForm({ ...eventForm, start_time: e.target.value })}
                />
              </Field>
              <Field label="End Time">
                <Input
                  type="time"
                  value={eventForm.end_time}
                  onChange={(e) => setEventForm({ ...eventForm, end_time: e.target.value })}
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Type">
                <Select
                  value={eventForm.event_type}
                  onValueChange={(v) => setEventForm({ ...eventForm, event_type: v as CalendarEventType })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="interview">Interview</SelectItem>
                    <SelectItem value="meeting">Meeting</SelectItem>
                    <SelectItem value="screening">Screening</SelectItem>
                    <SelectItem value="call">Call</SelectItem>
                    <SelectItem value="deadline">Deadline</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Task Type">
                <Select
                  value={eventForm.task_type}
                  onValueChange={(v) => setEventForm({ ...eventForm, task_type: v as CalendarEventTaskType })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="my-task">My Task</SelectItem>
                    <SelectItem value="follow-up">Follow Up</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <Field label="Notes (Optional)">
              <Textarea
                value={eventForm.description}
                onChange={(e) => setEventForm({ ...eventForm, description: e.target.value })}
                rows={2}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEventDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveEvent} disabled={!eventForm.title.trim()} loading={savingEvent}>
              {editingEvent ? "Save Changes" : "Create Event"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
