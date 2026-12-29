'use client'
import { motion } from 'motion/react'
import { ArrowRightIcon, ArrowUpRightIcon, MailIcon, XIcon } from 'lucide-react'
import { SocialBrandIcon } from '@/components/icons/brand-icons'
import { Spotlight } from '@/components/motion/spotlight'
import { Button } from '@/components/ui/button'
import {
  MorphingDialog,
  MorphingDialogTrigger,
  MorphingDialogContent,
  MorphingDialogClose,
  MorphingDialogContainer,
} from '@/components/motion/morphing-dialog'
import Link from 'next/link'
import { AnimatedBackground } from '@/components/motion/animated-background'
import { useReducedMotionPreference } from '@/components/motion/motion-provider'
import { GalleryGrid } from '@/modules/gallery/ui/gallery-grid'
import {
  MD_COL_SPAN_CLASS,
  SM_COL_SPAN_CLASS,
  computeBalancedRowSpans,
  type BalancedGridMaxCols,
} from '@/lib/balanced-grid'
import { useI18n } from '@/lib/i18n'
import { resolveSectionMaxColumns, type HomepageData } from '../home-model'
import { routes } from '@/lib/routes'
import { cn } from '@/lib/utils'

const VARIANTS_CONTAINER = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.15,
    },
  },
}

const VARIANTS_CONTAINER_REDUCED = {
  hidden: { opacity: 1 },
  visible: { opacity: 1, transition: { staggerChildren: 0 } },
}

const VARIANTS_SECTION = {
  hidden: { opacity: 0, y: 20, filter: 'blur(8px)' },
  visible: { opacity: 1, y: 0, filter: 'blur(0px)' },
}

const VARIANTS_SECTION_REDUCED = {
  hidden: { opacity: 1, y: 0, filter: 'blur(0px)' },
  visible: { opacity: 1, y: 0, filter: 'blur(0px)' },
}

const TRANSITION_SECTION = {
  duration: 0.3,
}

const TRANSITION_INSTANT = {
  duration: 0,
}

type ProjectVideoProps = {
  src: string
}

function ProjectVideo({ src }: ProjectVideoProps) {
  return (
    <MorphingDialog
      transition={{
        type: 'spring',
        bounce: 0,
        duration: 0.3,
      }}
    >
      <MorphingDialogTrigger>
        <video
          src={src}
          autoPlay
          loop
          muted
          className="aspect-video w-full cursor-zoom-in rounded-xl"
        />
      </MorphingDialogTrigger>
      <MorphingDialogContainer>
        <MorphingDialogContent className="relative aspect-video rounded-2xl bg-card p-1 ring-1 ring-border/50 ring-inset">
          <video
            src={src}
            autoPlay
            loop
            muted
            className="aspect-video h-[50vh] w-full rounded-xl md:h-[70vh]"
          />
        </MorphingDialogContent>
        <MorphingDialogClose
          className="fixed top-6 right-6 bg-background/90 shadow-sm"
          variants={{
            initial: { opacity: 0 },
            animate: {
              opacity: 1,
              transition: { delay: 0.3, duration: 0.1 },
            },
            exit: { opacity: 0, transition: { duration: 0 } },
          }}
        >
          <XIcon className="size-5" />
        </MorphingDialogClose>
      </MorphingDialogContainer>
    </MorphingDialog>
  )
}

function MagneticSocialLink({
  children,
  link,
  label,
}: {
  children: React.ReactNode
  link: string
  label?: string
}) {
  return (
    <Button asChild variant="default" size="default">
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        className="group font-medium"
      >
        <SocialBrandIcon url={link} label={label} className="size-4 shrink-0" />
        <span>{children}</span>
        <ArrowUpRightIcon
          className="size-3.5 opacity-75 transition-opacity duration-200 group-hover:opacity-100"
          aria-hidden="true"
        />
      </a>
    </Button>
  )
}

type HomeContentProps = {
  data: HomepageData
}

function Section({
  className,
  reducedMotion,
  children,
}: {
  className: string
  reducedMotion: boolean
  children: React.ReactNode
}) {
  return (
    <motion.section
      className={className}
      variants={reducedMotion ? VARIANTS_SECTION_REDUCED : VARIANTS_SECTION}
      transition={reducedMotion ? TRANSITION_INSTANT : TRANSITION_SECTION}
    >
      {children}
    </motion.section>
  )
}

function SectionHeading({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-baseline justify-between gap-4">
      <h2 className="text-sm font-medium text-muted-foreground">{children}</h2>
      {action}
    </div>
  )
}

export function HomeContent({ data }: HomeContentProps) {
  const { t } = useI18n()
  const { shouldReduceMotion } = useReducedMotionPreference()
  const { profile, writing, sections } = data

  return (
    <motion.main
      className="canvas-grid gap-y-14 md:gap-y-20"
      variants={shouldReduceMotion ? VARIANTS_CONTAINER_REDUCED : VARIANTS_CONTAINER}
      initial={shouldReduceMotion ? 'visible' : 'hidden'}
      animate="visible"
    >
      <Section reducedMotion={shouldReduceMotion} className="col-span-full space-y-6 md:col-span-7">
        <div>
          <h1 className="text-3xl font-medium md:text-4xl">{profile.name}</h1>
          {profile.role && <p className="mt-2 text-lg text-muted-foreground">{profile.role}</p>}
        </div>
        {profile.description && <p className="max-w-140 text-lg">{profile.description}</p>}
        {(profile.socialLinks.length > 0 || profile.email) && (
          <div className="flex flex-wrap items-center gap-3">
            {profile.socialLinks.map((link) => (
              <MagneticSocialLink key={`${link.label}:${link.link}`} link={link.link} label={link.label}>
                {link.label}
              </MagneticSocialLink>
            ))}
            {profile.email && (
              <Button asChild variant="outline" size="default">
                <a href={`mailto:${profile.email}`}>
                  <MailIcon aria-hidden="true" />
                  <span>{profile.email}</span>
                </a>
              </Button>
            )}
          </div>
        )}
      </Section>

      {writing.section.visible && (
        <Section reducedMotion={shouldReduceMotion} className="col-span-full md:col-span-5">
          <SectionHeading
            action={
              <Button asChild variant="quiet" size="sm">
                <Link href={routes.blog}>
                  <span>{t.blog.allPosts}</span>
                  <ArrowRightIcon aria-hidden="true" />
                </Link>
              </Button>
            }
          >
            {writing.section.title}
          </SectionHeading>
          {writing.posts.length > 0 ? (
            <div className="-mx-3 flex flex-col">
              <AnimatedBackground
                enableHover
                fullWidth
                className="h-full w-full rounded-xl bg-accent"
                transition={{
                  type: 'spring',
                  bounce: 0,
                  duration: 0.2,
                }}
              >
                {writing.posts.map((post) => (
                  <Link
                    key={post.id}
                    className="select-none rounded-xl px-3 py-3 outline-offset-2 outline-ring focus-visible:outline-2"
                    href={routes.post(post.id)}
                    data-id={post.id}
                  >
                    <div className="flex flex-col space-y-1">
                      <h3 className="font-medium text-foreground">{post.title}</h3>
                      {post.excerpt && (
                        <p className="line-clamp-2 text-sm text-muted-foreground">{post.excerpt}</p>
                      )}
                    </div>
                  </Link>
                ))}
              </AnimatedBackground>
            </div>
          ) : (
            <p className="text-muted-foreground">{t.posts.noPostsYet}</p>
          )}
        </Section>
      )}

      {sections.map((entry) => {
        if (entry.kind === 'gallery') {
          const maxCols = resolveSectionMaxColumns('gallery', entry.section.maxColumns)
          return (
            <Section key="gallery" reducedMotion={shouldReduceMotion} className="col-span-full">
              <SectionHeading
                action={
                  <Button asChild variant="quiet" size="sm">
                    <Link href={routes.gallery}>
                      <span>{t.gallery.allPhotos}</span>
                      <ArrowRightIcon aria-hidden="true" />
                    </Link>
                  </Button>
                }
              >
                {entry.section.title}
              </SectionHeading>
              <GalleryGrid items={entry.items} variant="showcase" maxColumns={maxCols} />
            </Section>
          )
        }

        if (entry.kind === 'projects') {
          const maxCols = resolveSectionMaxColumns('projects', entry.section.maxColumns)
          const smSpans = computeBalancedRowSpans(
            entry.items.length,
            Math.min(maxCols, 2) as BalancedGridMaxCols,
          )
          const mdSpans = computeBalancedRowSpans(entry.items.length, maxCols)
          return (
            <Section key="projects" reducedMotion={shouldReduceMotion} className="col-span-full">
              <SectionHeading>{entry.section.title}</SectionHeading>
              <div className="-mx-3 grid grid-cols-12 gap-2">
                <AnimatedBackground
                  enableHover
                  fullWidth
                  className="h-full w-full rounded-2xl bg-accent"
                  transition={{
                    type: 'spring',
                    bounce: 0,
                    duration: 0.2,
                  }}
                >
                  {entry.items.map((project, index) => {
                    const spanClass = cn(
                      'col-span-12',
                      SM_COL_SPAN_CLASS[smSpans[index] ?? 6],
                      MD_COL_SPAN_CLASS[mdSpans[index] ?? 4],
                    )
                    const cardContent = (
                      <div className="flex flex-1 flex-col space-y-1">
                        <h3 className="inline-flex items-center gap-1 font-medium text-foreground">
                          {project.video ? (
                            <a
                              className="inline-flex items-center gap-1 outline-none after:absolute after:inset-0 after:rounded-2xl after:content-['']"
                              href={project.link}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <span>{project.name}</span>
                              <ArrowUpRightIcon
                                className="size-4 shrink-0 text-muted-foreground transition-colors duration-200 group-hover:text-foreground"
                                aria-hidden="true"
                              />
                            </a>
                          ) : (
                            <>
                              <span>{project.name}</span>
                              <ArrowUpRightIcon
                                className="size-4 shrink-0 text-muted-foreground transition-colors duration-200 group-hover:text-foreground"
                                aria-hidden="true"
                              />
                            </>
                          )}
                        </h3>
                        <p className="text-sm leading-relaxed text-muted-foreground">
                          {project.description}
                        </p>
                      </div>
                    )

                    if (!project.video) {
                      return (
                        <a
                          key={project.id}
                          data-id={project.id}
                          href={project.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={cn(
                            spanClass,
                            'group flex h-full select-none flex-col rounded-2xl p-3 outline-offset-2 outline-ring focus-visible:outline-2',
                          )}
                        >
                          {cardContent}
                        </a>
                      )
                    }

                    return (
                      <div
                        key={project.id}
                        data-id={project.id}
                        onClick={event => {
                          const target = event.target
                          if (!(target instanceof Element) || !event.currentTarget.contains(target)) return
                          if (target.closest('a, button, [role="button"]')) return
                          window.open(project.link, '_blank', 'noopener,noreferrer')
                        }}
                        className={cn(
                          spanClass,
                          'group relative flex h-full cursor-pointer select-none flex-col rounded-2xl p-3 outline-offset-2 outline-ring has-[h3_a:focus-visible]:outline-2',
                        )}
                      >
                        <div className="flex h-full flex-col gap-3">
                          <div className="relative z-20 rounded-xl bg-muted/40 p-1 ring-1 ring-border/50 ring-inset">
                            <ProjectVideo src={project.video} />
                          </div>
                          {cardContent}
                        </div>
                      </div>
                    )
                  })}
                </AnimatedBackground>
              </div>
            </Section>
          )
        }

        const expMaxCols = resolveSectionMaxColumns('experience', entry.section.maxColumns)
        const expSmSpans = computeBalancedRowSpans(
          entry.items.length,
          Math.min(expMaxCols, 2) as BalancedGridMaxCols,
        )
        const expMdSpans = computeBalancedRowSpans(entry.items.length, expMaxCols)

        return (
          <Section key="experience" reducedMotion={shouldReduceMotion} className="col-span-full">
            <SectionHeading>{entry.section.title}</SectionHeading>
            <div className="grid grid-cols-12 gap-3">
              {entry.items.map((job, index) => (
                <a
                  className={cn(
                    'col-span-12',
                    SM_COL_SPAN_CLASS[expSmSpans[index] ?? 12],
                    MD_COL_SPAN_CLASS[expMdSpans[index] ?? 6],
                    'group relative overflow-hidden rounded-2xl bg-border p-[1px] outline-offset-2 outline-ring focus-visible:outline-2',
                  )}
                  href={job.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  key={job.id}
                >
                  <Spotlight
                    className="from-foreground via-foreground/90 to-foreground/80 blur-2xl"
                    size={64}
                  />
                  <div className="relative h-full w-full rounded-[15px] bg-background p-4">
                    <div className="relative flex w-full flex-row justify-between gap-4">
                      <div>
                        <h3 className="inline-flex items-center gap-1 font-medium text-foreground">
                          <span>{job.title}</span>
                          <ArrowUpRightIcon
                            className="size-4 shrink-0 text-muted-foreground transition-colors duration-200 group-hover:text-foreground"
                            aria-hidden="true"
                          />
                        </h3>
                        <p className="text-sm text-muted-foreground">{job.company}</p>
                      </div>
                      <p className="shrink-0 text-sm text-muted-foreground">
                        {job.start} - {job.end}
                      </p>
                    </div>
                  </div>
                </a>
              ))}
            </div>
          </Section>
        )
      })}
    </motion.main>
  )
}
