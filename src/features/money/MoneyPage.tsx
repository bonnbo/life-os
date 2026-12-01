import { useSearchParams } from 'react-router'
import { Plus } from 'lucide-react'
import { useDialogs } from '@/app/DialogProvider'
import { Button, PageHeader, Segmented } from '@/components/ui/primitives'
import { MonthView } from './MonthView'
import { QuickEntry } from './QuickEntry'
import { SlipScanner } from './SlipScanner'
import { YearView } from './YearView'
import { MoneySetup } from './MoneySetup'

type Tab = 'month' | 'add' | 'slip' | 'year' | 'setup'

export function MoneyPage() {
  const [params, setParams] = useSearchParams()
  const dialogs = useDialogs()
  const tab = (['month', 'add', 'slip', 'year', 'setup'].includes(params.get('tab') ?? '') ? params.get('tab') : 'month') as Tab
  return (
    <div>
      <PageHeader
        title="รายรับ-รายจ่าย"
        description="บันทึกตามวันที่จ่ายเงิน · เวลาไทย"
        actions={
          <>
            <Segmented
              value={tab}
              onChange={(t) => setParams(t === 'month' ? {} : { tab: t }, { replace: true })}
              size="sm"
              className="max-w-full overflow-x-auto"
              options={[
                { value: 'month', label: 'เดือนนี้' },
                { value: 'add', label: 'บันทึก' },
                { value: 'slip', label: 'สลิป' },
                { value: 'year', label: 'รายปี' },
                { value: 'setup', label: 'ตั้งค่างบ' },
              ]}
            />
            <Button variant="primary" onClick={() => dialogs.openExpense()}>
              <Plus className="h-4 w-4" /> รายจ่าย
            </Button>
          </>
        }
      />
      {tab === 'month' && <MonthView />}
      {tab === 'add' && (
        <div className="mx-auto grid max-w-xl gap-4">
          <QuickEntry autoFocus />
          <p className="text-center text-xs text-muted">หรือ</p>
          <Button variant="outline" size="lg" onClick={() => dialogs.openExpense()}>
            <Plus className="h-4 w-4" /> กรอกแบบฟอร์มเต็ม
          </Button>
        </div>
      )}
      {tab === 'slip' && <SlipScanner />}
      {tab === 'year' && <YearView />}
      {tab === 'setup' && <MoneySetup />}
    </div>
  )
}
