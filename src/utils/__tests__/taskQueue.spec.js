import { createTaskQueue } from '../taskQueue'

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

describe('createTaskQueue', () => {
  it('runs every task, one at a time and in order', async () => {
    const log = []
    const busy = []
    const addTask = createTaskQueue(isBusy => busy.push(isBusy))
    const makeTask = (name, ms) => async () => {
      log.push(`${name} start`)
      await wait(ms)
      log.push(`${name} end`)
      return name
    }

    expect(await Promise.all([addTask(makeTask('verse', 10)), addTask(makeTask('chapter', 0))])).toEqual(['verse', 'chapter'])
    expect(log).toEqual(['verse start', 'verse end', 'chapter start', 'chapter end'])
    expect(busy).toEqual([true, false])
  })

  it('goes on after a task fails', async () => {
    const busy = []
    const addTask = createTaskQueue(isBusy => busy.push(isBusy))
    const failed = addTask(() => Promise.reject(new Error('no zip')))
    const next = addTask(() => 'loaded')

    await expect(failed).rejects.toThrow('no zip')
    expect(await next).toEqual('loaded')
    expect(busy).toEqual([true, false])
  })
})
