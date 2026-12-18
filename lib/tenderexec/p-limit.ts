// p-limit's default export in a few lines (no p-limit dependency): run at most `n` of the queued tasks at once.
export default function pLimit(n: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  const next = () => { active--; queue.shift()?.(); };
  return <T>(fn: () => Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const run = () => { active++; fn().then(resolve, reject).finally(next); };
      if (active < n) run(); else queue.push(run);
    });
}
