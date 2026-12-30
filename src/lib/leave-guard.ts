// While a file is being uploaded, leaving the screen would lose it. The menu asks here first, and the
// new post screen shows the question inside the page.

type Ask = (goTo: string) => void;
let ask: Ask | null = null;

export function guardLeaving(question: Ask): () => void {
  ask = question;
  const warn = (e: BeforeUnloadEvent) => e.preventDefault(); // closing the page: the browser asks
  window.addEventListener("beforeunload", warn);
  return () => {
    window.removeEventListener("beforeunload", warn);
    if (ask === question) ask = null;
  };
}

/** For onNavigate of a link. */
export function askBeforeLeaving(href: string) {
  return (e: { preventDefault: () => void }) => {
    if (!ask) return;
    e.preventDefault();
    ask(href);
  };
}
