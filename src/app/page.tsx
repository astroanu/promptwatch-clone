import Link from "next/link";
import { createProject } from "@/app/actions";
import { ProjectFields } from "@/components/project-fields";
import { button, Card } from "@/components/ui";
import { listProjects } from "@/server/queries";

export const dynamic = "force-dynamic";

export default function Home() {
  const projects = listProjects();

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Card title="Projects">
        {projects.length === 0 ? (
          <p className="text-sm text-gray-500">No projects yet.</p>
        ) : (
          <ul className="divide-y">
            {projects.map((p) => (
              <li key={p.id} className="py-2">
                <Link href={`/projects/${p.id}`} className="font-medium hover:underline">
                  {p.brand}
                </Link>
                <span className="ml-2 text-sm text-gray-500">{p.website}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="New project">
        <form action={createProject} className="space-y-3">
          <ProjectFields />
          <button className={button}>Create project</button>
        </form>
      </Card>
    </div>
  );
}
