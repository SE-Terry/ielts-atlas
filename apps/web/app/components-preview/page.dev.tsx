"use client";
// Every shared control in every state, for `next dev` only (see pageExtensions in next.config.ts). All text is invented.
import { Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { FinishButton } from "@/components/exam/frame";
import { FiledRow } from "@/components/shelf";
import {
  Button,
  Empty,
  Failure,
  Input,
  Label,
  LinkButton,
  Notice,
  PageHeader,
  Pager,
  RowsSkeleton,
  SectionTitle,
  Segmented,
  Select,
  Skeleton,
  Tag,
} from "@/components/ui";

const LONG =
  "A very long invented name that no real page should need, but which must not break the layout when it comes";
const variants = ["primary", "secondary", "quiet"] as const;

function Part({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section className="mb-10" data-part={name}>
      <SectionTitle>{name}</SectionTitle>
      <div className="flex flex-wrap items-start gap-4">{children}</div>
    </section>
  );
}

export default function ComponentsPreview() {
  const [choice, setChoice] = useState<"one" | "two" | "three">("one");
  const [offset, setOffset] = useState(20);
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <PageHeader
        title="Components"
        lede="Development only. Not part of a production build."
        back={{ href: "/", label: "Atlas" }}
        actions={<Button>Action</Button>}
      />
      <Part name="Button">
        {variants.map((v) => (
          <div key={v} className="flex flex-wrap gap-2">
            <Button variant={v}>{v}</Button>
            <Button variant={v} size="sm">
              Small
            </Button>
            <Button variant={v} disabled>
              Disabled
            </Button>
            <Button variant={v} busy>
              Busy
            </Button>
            <Button variant={v}>
              <Plus aria-hidden className="size-4" /> With icon
            </Button>
          </div>
        ))}
        <LinkButton href="/components-preview">Link</LinkButton>
        <Button>{LONG}</Button>
        <FinishButton />
      </Part>
      <Part name="Select">
        <div className="w-24">
          <Select aria-label="Narrow">
            <option>Page 10</option>
          </Select>
        </div>
        <div className="w-56">
          <Select aria-label="Usual">
            <option>Academic</option>
          </Select>
        </div>
        <div className="w-56">
          <Select aria-label="Long value">
            <option>{LONG}</option>
          </Select>
        </div>
        <div className="w-56">
          <Select aria-label="Disabled" disabled>
            <option>Not available</option>
          </Select>
        </div>
        <div className="w-56">
          <Select aria-label="Invalid" aria-invalid>
            <option>Choose one</option>
          </Select>
        </div>
        <div className="w-56" dir="rtl">
          <Select aria-label="Right to left">
            <option>Academic</option>
          </Select>
        </div>
      </Part>
      <Part name="Input">
        <div className="w-64">
          <Label htmlFor="i1" hint="optional">
            Name
          </Label>
          <Input id="i1" placeholder="Placeholder" />
        </div>
        <div className="w-64">
          <Label htmlFor="i2">Filled</Label>
          <Input id="i2" defaultValue={LONG} />
        </div>
        <div className="w-64">
          <Label htmlFor="i3">Disabled</Label>
          <Input id="i3" disabled defaultValue="Fixed" />
        </div>
      </Part>
      <Part name="Segmented">
        <Segmented
          name="s"
          legend="With a legend"
          value={choice}
          options={[
            ["one", "One"],
            ["two", "Two"],
            ["three", "Three words here"],
          ]}
          onChange={setChoice}
        />
        <div className="w-60">
          <Segmented
            name="n"
            legend="Narrow"
            value={choice}
            options={[
              ["one", "Original document"],
              ["two", "Extracted text"],
              ["three", "Third"],
            ]}
            onChange={setChoice}
          />
        </div>
      </Part>
      <Part name="Tag">
        {(["plain", "ready", "warn", "accent", "correct", "wrong"] as const).map((t) => (
          <Tag key={t} tone={t}>
            {t}
          </Tag>
        ))}
      </Part>
      <Part name="Notice">
        <Notice title="Information">Something worth knowing.</Notice>
        <Notice tone="warn">{LONG}</Notice>
      </Part>
      <Part name="Empty and failure">
        <Empty title="Nothing here yet" action={<Button size="sm">Start</Button>}>
          What to do next.
        </Empty>
        <Failure message="The server did not answer." retry={() => undefined} />
        <Failure offline title="You are offline" />
      </Part>
      <Part name="Rows">
        <ul className="w-full divide-y divide-rule border-b border-rule">
          <FiledRow mark="R" href="/components-preview" title="A usual row" detail="3 passages" />
          <FiledRow
            mark="L"
            href="/components-preview"
            title={LONG}
            detail={LONG}
            state={<Tag tone="warn">Reference only</Tag>}
          />
        </ul>
      </Part>
      <Part name="Loading">
        <Skeleton className="h-10 w-40" />
        <div className="w-full">
          <RowsSkeleton rows={2} />
        </div>
      </Part>
      <Part name="Pager">
        <div className="w-full">
          <Pager offset={offset} limit={20} count={20} onChange={setOffset} />
        </div>
      </Part>
    </main>
  );
}
