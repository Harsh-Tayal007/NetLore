export function desktopMenuHover(change: (group: string, fromHover: boolean) => void) {
  let group = "";
  let fromHover = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function cancel() {
    clearTimeout(timer);
    timer = undefined;
  }

  function choose(next: string, hover = false) {
    cancel();
    group = next;
    fromHover = hover;
    change(group, fromHover);
  }

  return {
    current: () => ({ group, fromHover }),
    cancel,
    choose,
    enter(next: string) {
      cancel();
      if (next !== group && (!group || fromHover)) timer = setTimeout(() => choose(next, true), 120);
    },
    leave() {
      cancel();
      if (group && fromHover) timer = setTimeout(() => choose(""), 200);
    },
    dismiss(target: string) {
      if (target === group) choose("");
    },
  };
}
