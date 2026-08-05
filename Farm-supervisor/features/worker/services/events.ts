import { Task } from "@/features/worker/types";

type TaskHandler = (task: Task) => void;

class TaskEvents {
  private handlers: Record<string, Set<TaskHandler>> = {};

  on(event: string, cb: TaskHandler) {
    this.handlers[event] = this.handlers[event] || new Set();
    this.handlers[event].add(cb);
  }

  off(event: string, cb: TaskHandler) {
    this.handlers[event]?.delete(cb);
  }

  emit(event: string, payload: Task) {
    // debug
    try {
      // eslint-disable-next-line no-console
      console.debug("[taskEvents] emit", event, payload?.id);
    } catch (e) {}
    const set = this.handlers[event];
    if (!set) return;
    for (const cb of Array.from(set)) cb(payload);
  }
}

export const taskEvents = new TaskEvents();

export default taskEvents;
