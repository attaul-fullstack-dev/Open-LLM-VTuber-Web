/* eslint-disable no-promise-executor-return */
/* eslint-disable arrow-parens */
export class TaskQueue {
  private queue: (() => Promise<void>)[] = [];

  private running = false;

  private taskInterval: number;

  private pendingComplete = false;

  private activeTasks = new Set<Promise<void>>();

  /**
   * Tasks detached by clearQueue() that have not settled yet. They no
   * longer count as "busy" (clearQueue is the anti-wedge primitive:
   * waitForCompletion must settle even if a stopped playback promise
   * never does), but a task added AFTER the clear must not start until
   * they settle — otherwise the new audio/lip-sync overlaps the old one
   * that is still playing.
   */
  private detachedTasks = new Set<Promise<void>>();

  private waitingForDetached = false;

  constructor(taskIntervalMs = 3000) {
    this.taskInterval = taskIntervalMs;
  }

  addTask(task: () => Promise<void>) {
    this.queue.push(task);
    this.runNextTask();
  }

  clearQueue() {
    this.queue = [];
    for (const taskPromise of this.activeTasks) {
      this.detachedTasks.add(taskPromise);
      const forget = () => this.detachedTasks.delete(taskPromise);
      taskPromise.then(forget, forget);
    }
    this.activeTasks.clear();
    this.running = false;
  }

  private runNextTask() {
    if (this.running || this.queue.length === 0) {
      if (this.queue.length === 0 && this.activeTasks.size === 0 && this.pendingComplete) {
        this.pendingComplete = false;
      }
      return;
    }

    if (this.detachedTasks.size > 0) {
      // A cleared task is still settling; hold the new task until it
      // finishes so playback never overlaps. One waiter at a time.
      if (!this.waitingForDetached) {
        this.waitingForDetached = true;
        Promise.allSettled([...this.detachedTasks]).then(() => {
          this.waitingForDetached = false;
          this.runNextTask();
        });
      }
      return;
    }

    const task = this.queue.shift();
    if (!task) return;

    this.running = true;
    // Assigned synchronously by the IIFE below before finally can run;
    // definite-assignment assertion for the self-reference in finally.
    let taskPromise!: Promise<void>;
    taskPromise = (async () => {
      try {
        await task();
        await new Promise(resolve => setTimeout(resolve, this.taskInterval));
      } catch (error) {
        console.error('Task Queue Error', error);
      } finally {
        this.activeTasks.delete(taskPromise);
        // Only the still-current run may flip `running` back off. A run
        // detached by clearQueue must not mark the queue idle (or start
        // the next task) underneath a newer run.
        if (!this.detachedTasks.has(taskPromise)) {
          this.running = false;
          this.runNextTask();
        }
      }
    })();
    this.activeTasks.add(taskPromise);
  }

  public hasTask(): boolean {
    return this.queue.length > 0 || this.activeTasks.size > 0 || this.running;
  }

  public waitForCompletion(): Promise<void> {
    this.pendingComplete = true;
    return new Promise((resolve) => {
      const check = () => {
        if (!this.hasTask()) {
          resolve();
        } else {
          setTimeout(check, 100);
        }
      };
      check();
    });
  }
}

export const audioTaskQueue = new TaskQueue(20);
