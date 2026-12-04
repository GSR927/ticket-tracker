import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { LazyMotion, MotionConfig } from 'motion/react'
import { useState, type ReactNode } from 'react'
import { createQueryClient } from './queryClient'

const loadMotionFeatures = () => import('./lib/motionFeatures').then((module) => module.default)

export function AppProviders({ children, client }: { children: ReactNode; client?: QueryClient }) {
  const [queryClient] = useState(() => client ?? createQueryClient())
  return (
    <QueryClientProvider client={queryClient}>
      {/* Honour the operating system's "reduce motion" setting for every animation. */}
      <MotionConfig reducedMotion="user">
        <LazyMotion features={loadMotionFeatures} strict>
          {children}
        </LazyMotion>
      </MotionConfig>
    </QueryClientProvider>
  )
}
