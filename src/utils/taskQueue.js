/**
 * makes a queue that runs async tasks one at a time, in the order they were added
 * @param {function(boolean): void} [onBusyChange] - called with true when a task is added to an idle queue, and with
 *    false when no tasks are left
 * @return {function(function(): Promise): Promise} adds a task, and returns a promise for its result. A task that fails
 *    doesn't stop the ones after it.
 */
export function createTaskQueue(onBusyChange) {
  let lastTask = Promise.resolve()
  let pendingCount = 0

  return function addTask(task) {
    pendingCount++

    if (pendingCount === 1) {
      onBusyChange?.(true)
    }

    const result = lastTask.then(task).finally(() => {
      pendingCount--

      if (!pendingCount) {
        onBusyChange?.(false)
      }
    })
    lastTask = result.catch(() => {})
    return result
  }
}
