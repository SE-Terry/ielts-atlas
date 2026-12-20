import type {ReactNode} from "react";
// Keep answer controls mounted under the session's existing autosave and scoring lifecycle.
export function WorkbookExercise({title,instructions,children}:{title:string; instructions:string; children:ReactNode}){
 return <article className="min-w-0 overflow-hidden rounded-2xl border border-rule bg-surface shadow-1 [overflow-wrap:anywhere]">
  <header className="border-b border-rule bg-textbook-tint/60 px-5 py-4">
    <h2 className="text-xl font-extrabold tracking-tight">{title}</h2>
    <p className="mt-2 leading-7">{instructions}</p>
  </header>
  <div className="p-4 sm:p-6">{children}</div>
 </article>
}
