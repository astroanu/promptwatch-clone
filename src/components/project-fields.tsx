import type { Project } from "@/db/schema";
import { input } from "./ui";

/** Shared inputs for the create and edit project forms. */
export function ProjectFields({ project }: { project?: Project }) {
  return (
    <>
      <label className="block text-sm">
        Brand name
        <input name="brand" required defaultValue={project?.brand} className={input} placeholder="Fathom" />
      </label>
      <label className="block text-sm">
        Website
        <input
          name="website"
          required
          defaultValue={project?.website}
          className={input}
          placeholder="https://usefathom.com"
        />
      </label>
      <label className="block text-sm">
        Aliases <span className="text-gray-500">(comma separated, also count as a mention)</span>
        <input
          name="aliases"
          defaultValue={project?.aliases.join(", ")}
          className={input}
          placeholder="Fathom Analytics"
        />
      </label>
      <label className="block text-sm">
        Competitors <span className="text-gray-500">(comma separated, optional)</span>
        <input
          name="competitors"
          defaultValue={project?.competitors.join(", ")}
          className={input}
          placeholder="Plausible, Google Analytics"
        />
      </label>
    </>
  );
}
