import React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva } from 'class-variance-authority'
import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { renderToStaticMarkup } from 'react-dom/server'

// shadcn/ui new-york-v4 primitives, with the variants used by this site.
const cn = (...inputs) => twMerge(clsx(inputs))

const buttonVariants = cva(
  'inline-flex min-h-11 w-fit items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium no-underline focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary/90',
        outline: 'border border-border bg-background hover:bg-accent hover:text-accent-foreground',
      },
    },
    defaultVariants: { variant: 'default' },
  },
)

function Button({ asChild, variant, className, ...props }) {
  const Component = asChild ? Slot : 'button'
  return <Component data-slot="button" className={cn(buttonVariants({ variant }), className)} {...props} />
}

function Input({ className, ...props }) {
  return <input data-slot="input" className={cn(
    'min-h-11 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
    className,
  )} {...props} />
}

export function searchInput(placeholder) {
  return renderToStaticMarkup(<Input id="search" name="q" type="search" placeholder={placeholder}
    autoComplete="off" aria-controls="search-results" />)
}

const viewerIcons = {
  minus: 'M5 12h14',
  plus: 'M5 12h14m-7-7v14',
  fit: 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  fullscreen: 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5M4 4l5 5m11-5-5 5M4 20l5-5m11 5-5-5',
}

export function quipuViewer({ text, diagram, recordId, lazy }) {
  const copy = text.viewer
  return renderToStaticMarkup(
    <div className="quipu-viewer" data-viewer data-model-src={diagram.model}>
      <div className="viewer-toolbar" hidden>
        <div className="viewer-tools" role="group" aria-label={copy.mode}>
          <Button type="button" variant="outline" data-action="svg" aria-pressed="true">2D <span>SVG</span></Button>
          <Button type="button" variant="outline" data-action="3d" aria-pressed="false">3D <span>{copy.fibers}</span></Button>
        </div>
      </div>
      <div className="diagram-scroll" role="region" aria-label={`${text.diagram} · ${recordId}`} tabIndex={0}>
        <img src={diagram.path} width={diagram.width} height={diagram.height}
          alt={`${text.diagram} · ${recordId}`} draggable="false" loading={lazy ? 'lazy' : undefined} />
      </div>
      <div className="viewer-dock" role="group" aria-label={copy.controls} hidden>
        <div className="viewer-tools" role="group" aria-label={copy.zoom}>
          {Object.entries(viewerIcons).map(([action, path]) => <Button key={action} type="button" variant="outline"
            data-action={action} aria-label={copy[action]} title={copy[action]}
            aria-pressed={action === 'fullscreen' ? false : undefined} hidden={action === 'fullscreen'}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>
          </Button>)}
        </div>
      </div>
      <div className="viewer-caption" hidden>
        <p data-hint="svg">{copy.svgHint}</p>
        <p data-hint="3d" hidden>{copy.modelHint}</p>
        <p role="status" data-status data-loading={copy.loading} data-error={copy.error} data-fullscreen-error={copy.fullscreenError} />
      </div>
    </div>,
  )
}

export function researchSection({ text, repository, dataSource, sourceCommit, sqlite, csv, organization, upstream, registryCount, codeSource, page = false }) {
  return renderToStaticMarkup(
    <section className="research" id="research">
      {page && <><h1>{text.about}</h1><p className="intro">{text.footerMission}</p></>}
      <h2>{text.database}</h2>
      <p>{text.repository.replace('{registry}', registryCount)}</p>
      <p>{text.basedOn} <a href={upstream}>Open Khipu Repository 2.1.0</a> · <a href={dataSource}><code>{sourceCommit.slice(0, 7)}</code></a></p>
      <div className="research-actions">
        <Button asChild><a href={repository}>{text.viewRepository} <span aria-hidden="true">↗</span></a></Button>
        <Button asChild variant="outline"><a href={sqlite}>{text.sqliteFile}</a></Button>
        <Button asChild variant="outline"><a href={csv}>{text.csvFile}</a></Button>
      </div>
      <div className="record-links">
        <a href={dataSource}>{text.source}</a>
        <a href={`${organization}/quipus-processing`}>{text.processing}</a>
        <a href={codeSource}>{text.code}</a>
      </div>
    </section>,
  )
}
