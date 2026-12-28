import { lazy, Suspense } from 'react'
import { HashRouter, Link, Route, Routes, useLocation } from 'react-router'
import { AppProvider } from '@/app/AppProvider'
import { DialogProvider } from '@/app/DialogProvider'
import { Layout } from '@/app/Layout'
import { FeedbackProvider } from '@/components/feedback'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { CardSkeleton, EmptyState } from '@/components/ui/primitives'

// Route-level code splitting: each module loads on first visit.
const TodayPage = lazy(() => import('@/features/today/TodayPage').then((m) => ({ default: m.TodayPage })))
const WorkPage = lazy(() => import('@/features/work/WorkPage').then((m) => ({ default: m.WorkPage })))
const SelfCarePage = lazy(() => import('@/features/selfcare/SelfCarePage').then((m) => ({ default: m.SelfCarePage })))
const FitnessPage = lazy(() => import('@/features/fitness/FitnessPage').then((m) => ({ default: m.FitnessPage })))
const GroceriesPage = lazy(() => import('@/features/groceries/GroceriesPage').then((m) => ({ default: m.GroceriesPage })))
const CalendarPage = lazy(() => import('@/features/calendar/CalendarPage').then((m) => ({ default: m.CalendarPage })))
const NotebookPage = lazy(() => import('@/features/notebook/NotebookPage').then((m) => ({ default: m.NotebookPage })))
const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const PlannerPage = lazy(() => import('@/features/tasks/PlannerPage').then((m) => ({ default: m.PlannerPage })))
const HabitsPage = lazy(() => import('@/features/habits/HabitsPage').then((m) => ({ default: m.HabitsPage })))
const GoalsPage = lazy(() => import('@/features/goals/GoalsPage').then((m) => ({ default: m.GoalsPage })))
const MoodPage = lazy(() => import('@/features/mood/MoodPage').then((m) => ({ default: m.MoodPage })))
const GardenPage = lazy(() => import('@/features/garden/GardenPage').then((m) => ({ default: m.GardenPage })))
const WheelPage = lazy(() => import('@/features/wheel/WheelPage').then((m) => ({ default: m.WheelPage })))
const HealthPage = lazy(() => import('@/features/health/HealthPage').then((m) => ({ default: m.HealthPage })))
const BrainPage = lazy(() => import('@/features/notes/BrainPage').then((m) => ({ default: m.BrainPage })))
const ReviewPage = lazy(() => import('@/features/review/ReviewPage').then((m) => ({ default: m.ReviewPage })))
const MoneyPage = lazy(() => import('@/features/money/MoneyPage').then((m) => ({ default: m.MoneyPage })))
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })))

function NotFound() {
  return <EmptyState title="ไม่พบหน้านี้" description="ลิงก์อาจไม่ถูกต้อง" action={<Link className="text-sm text-accent hover:underline" to="/">กลับหน้าหลัก</Link>} />
}

/** Reset the error boundary when the route changes. */
function Page({ children, label }: { children: React.ReactNode; label: string }) {
  const { pathname } = useLocation()
  return (
    <ErrorBoundary key={pathname} label={label}>
      <Suspense fallback={<CardSkeleton rows={6} />}>{children}</Suspense>
    </ErrorBoundary>
  )
}

export default function App() {
  return (
    <ErrorBoundary label="แอป">
      <FeedbackProvider>
        <AppProvider>
          <HashRouter>
            <DialogProvider>
              <Routes>
                <Route element={<Layout />}>
                  <Route index element={<Page label="Today"><TodayPage /></Page>} />
                  <Route path="work" element={<Page label="Work"><WorkPage /></Page>} />
                  <Route path="selfcare" element={<Page label="Self-care"><SelfCarePage /></Page>} />
                  <Route path="fitness" element={<Page label="Fitness"><FitnessPage /></Page>} />
                  <Route path="groceries" element={<Page label="Groceries"><GroceriesPage /></Page>} />
                  <Route path="calendar" element={<Page label="Calendar"><CalendarPage /></Page>} />
                  <Route path="notebook" element={<Page label="Notebook"><NotebookPage /></Page>} />
                  <Route path="dashboard" element={<Page label="Dashboard"><DashboardPage /></Page>} />
                  <Route path="planner" element={<Page label="Planner"><PlannerPage /></Page>} />
                  <Route path="money" element={<Page label="Money"><MoneyPage /></Page>} />
                  <Route path="habits" element={<Page label="Habits"><HabitsPage /></Page>} />
                  <Route path="goals" element={<Page label="Goals"><GoalsPage /></Page>} />
                  <Route path="mood" element={<Page label="Mood Diary"><MoodPage /></Page>} />
                  <Route path="garden" element={<Page label="My Garden"><GardenPage /></Page>} />
                  <Route path="wheel" element={<Page label="Life Wheel"><WheelPage /></Page>} />
                  <Route path="health" element={<Page label="Health"><HealthPage /></Page>} />
                  <Route path="brain" element={<Page label="Second Brain"><BrainPage /></Page>} />
                  <Route path="review" element={<Page label="Weekly Review"><ReviewPage /></Page>} />
                  <Route path="settings" element={<Page label="Settings"><SettingsPage /></Page>} />
                  <Route path="*" element={<NotFound />} />
                </Route>
              </Routes>
            </DialogProvider>
          </HashRouter>
        </AppProvider>
      </FeedbackProvider>
    </ErrorBoundary>
  )
}
