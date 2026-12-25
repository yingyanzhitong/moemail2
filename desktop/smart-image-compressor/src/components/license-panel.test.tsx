import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { LicensePanel } from '@/components/license-panel'
import type { LicenseView } from '@/types'

const base: LicenseView = {
  id: 'license',
  status: 'active',
  used: 3200,
  limit: 12345,
  tokenCount: 24,
  startsAt: '2026-07-01T00:00:00.000Z',
  expiresAt: '2099-08-01T00:00:00.000Z',
  scheduledPeriods: [],
  packages: [{
    id: 'license',
    status: 'active',
    used: 3200,
    limit: 12345,
    startsAt: '2026-07-01T00:00:00.000Z',
    expiresAt: '2099-08-01T00:00:00.000Z',
    scheduledPeriods: [],
  }],
}

function view(overrides: Partial<LicenseView> = {}) {
  const onInspectUsage = vi.fn()
  const onDeletePackage = vi.fn()
  const onActivatePendingPackage = vi.fn()
  const { packages: overridePackages, ...rootOverrides } = overrides
  const license = { ...base, ...rootOverrides }
  license.packages = overridePackages ?? [{
    ...base.packages[0],
    status: license.status,
    used: license.used,
    limit: license.limit,
    startsAt: license.startsAt,
    expiresAt: license.expiresAt,
    scheduledPeriods: license.scheduledPeriods,
    message: license.message,
  }]
  const result = render(
    <LicensePanel
      license={license}
      refreshing={false}
      onRefresh={vi.fn()}
      debugUsageEnabled
      onInspectUsage={onInspectUsage}
      usageDisabled={false}
      onDeletePackage={onDeletePackage}
      deletingPackageId={null}
      onActivatePendingPackage={onActivatePendingPackage}
      activatingPackageId={null}
      onActivate={vi.fn()}
      outputMode="new_folder"
      outputDisabled={false}
      onOutputModeChange={vi.fn()}
    />,
  )
  return { ...result, onInspectUsage, onDeletePackage, onActivatePendingPackage }
}

describe('授权面板', () => {
  it('有效授权仅展示逻辑额度，不展示 Token 数量或敏感内容', () => {
    const { container } = view()
    expect(screen.getByRole('heading', { name: '授权有效' })).toBeInTheDocument()
    expect(screen.getByText('3,200')).toBeInTheDocument()
    expect(screen.getByText('/ 12,345')).toBeInTheDocument()
    expect(screen.queryByText('Token 数量')).not.toBeInTheDocument()
    expect(screen.queryByText('24')).not.toBeInTheDocument()
    expect(container.textContent).not.toMatch(/api.?key|compression-count/i)
  })

  it('展示续费已排期', () => {
    view({ scheduledPeriods: [{ startsAt: '2099-08-01T00:00:00.000Z', expiresAt: '2099-08-31T00:00:00.000Z', limit: 20000 }] })
    expect(screen.getByText('套餐 1 · 续费期 1')).toBeInTheDocument()
    expect(screen.getByText('已排期')).toBeInTheDocument()
  })

  it('只有未来排期时不重复展示手动激活入口', () => {
    view({ status: 'pending', startsAt: null, scheduledPeriods: [{ startsAt: '2099-08-01T00:00:00.000Z', expiresAt: '2099-08-31T00:00:00.000Z', limit: 20000 }] })
    expect(screen.getByText('已排期')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '激活套餐' })).not.toBeInTheDocument()
  })

  it('在三天内到期时给出即将到期状态', () => {
    view({ expiresAt: new Date(Date.now() + 2 * 86400000).toISOString() })
    expect(screen.getByRole('heading', { name: '授权即将到期' })).toBeInTheDocument()
  })

  it.each([
    ['unlicensed', '等待激活'],
    ['expired', '授权已到期'],
    ['exhausted', '本期额度已用尽'],
    ['revoked', '套餐已失效'],
    ['offline', '无法连接授权服务'],
    ['clock_invalid', '系统时间异常'],
  ] satisfies Array<[LicenseView['status'], string]>)('状态 %s 会暂停新批次并提示恢复入口', (status, label) => {
    view({ status })
    expect(screen.getByRole('heading', { name: label })).toBeInTheDocument()
    expect(screen.getByText('新批次已暂停')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '激活授权' })).toBeInTheDocument()
  })

  it('仅展示新文件夹和覆盖原文件两种输出方式', () => {
    view()
    expect(screen.getByRole('radio', { name: /导出到新文件夹/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: /覆盖原文件/ })).not.toBeChecked()
    expect(screen.queryByText(/副本/)).not.toBeInTheDocument()
  })

  it('点击逻辑额度卡片时打开 TinyPNG 使用情况入口', () => {
    const { onInspectUsage } = view()
    fireEvent.click(screen.getByRole('button', { name: '查看套餐 1的 TinyPNG Token 使用情况' }))
    expect(onInspectUsage).toHaveBeenCalledWith('license')
  })

  it('关闭开发调试开关后不提供 TinyPNG 使用情况入口', () => {
    const onInspectUsage = vi.fn()
    render(
      <LicensePanel
        license={base}
        refreshing={false}
        onRefresh={vi.fn()}
        debugUsageEnabled={false}
        onInspectUsage={onInspectUsage}
        usageDisabled={false}
      onDeletePackage={vi.fn()}
      deletingPackageId={null}
      onActivatePendingPackage={vi.fn()}
      activatingPackageId={null}
        onActivate={vi.fn()}
        outputMode="new_folder"
        outputDisabled={false}
        onOutputModeChange={vi.fn()}
      />,
    )
    expect(screen.queryByRole('button', { name: '查看套餐 1的 TinyPNG Token 使用情况' })).not.toBeInTheDocument()
    expect(onInspectUsage).not.toHaveBeenCalled()
  })

  it('分开展示旧套餐和从今天开始的新套餐，并标注优先使用顺序', () => {
    view({
      packages: [
        base.packages[0],
        {
          id: 'new-license',
          status: 'active',
          used: 12,
          limit: 10000,
          startsAt: '2026-07-21T00:00:00.000Z',
          expiresAt: '2026-08-20T00:00:00.000Z',
          scheduledPeriods: [],
        },
      ],
    })
    expect(screen.getByText('套餐 1')).toBeInTheDocument()
    expect(screen.getByText('套餐 2')).toBeInTheDocument()
    expect(screen.getByText('优先使用')).toBeInTheDocument()
    expect(screen.getByText('后续使用')).toBeInTheDocument()
  })

  it('优先展示有效套餐，保留原编号，失效套餐默认收起', () => {
    const item = base.packages[0]
    const { container, onActivatePendingPackage } = view({
      packages: [
        { ...item, id: 'old', status: 'expired' },
        { ...item, id: 'pending', status: 'pending', startsAt: null, expiresAt: null },
        item,
        { ...item, id: 'empty', status: 'exhausted' },
        { ...item, id: 'invalid', status: 'activation_failed', startsAt: null, expiresAt: null },
      ],
    })
    const labels = () => Array.from(container.querySelectorAll('.package-card'), card => card.textContent?.slice(0, 4))
    expect(labels()).toEqual(['套餐 3', '套餐 2'])
    expect(screen.getByText('优先使用').closest('.package-card')).toHaveTextContent('套餐 3')
    fireEvent.click(screen.getByRole('button', { name: '激活套餐' }))
    expect(onActivatePendingPackage).toHaveBeenCalledWith('pending')
    const toggle = screen.getByRole('button', { name: /失效套餐.*3/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(labels()).toEqual(['套餐 3', '套餐 2', '套餐 1', '套餐 4', '套餐 5'])
    expect(screen.getByText('无法激活')).toBeInTheDocument()
    expect(screen.getAllByText('优先使用')).toHaveLength(1)
    fireEvent.click(toggle)
    expect(screen.queryByText('套餐 1')).not.toBeInTheDocument()
  })

  it('右键待激活套餐不会直接删除，取消后可重新选择并确认', () => {
    const { onDeletePackage, onActivatePendingPackage } = view({
      packages: [base.packages[0], { ...base.packages[0], id: 'pending', status: 'pending', startsAt: null, expiresAt: null }],
    })
    const open = () => {
      expect(fireEvent.contextMenu(screen.getByText('套餐 2'))).toBe(false)
      fireEvent.click(screen.getByRole('menuitem', { name: '删除套餐' }))
      expect(screen.getByRole('dialog', { name: '确认删除套餐 2？' })).toBeInTheDocument()
      expect(onDeletePackage).not.toHaveBeenCalled()
    }
    open()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    open()
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }))
    expect(onDeletePackage).toHaveBeenCalledExactlyOnceWith('pending')
    expect(onActivatePendingPackage).not.toHaveBeenCalled()
  })

  it('有效套餐的右键菜单可用 Esc 关闭，不触发用量查询或删除', () => {
    const { onDeletePackage, onInspectUsage } = view()
    fireEvent.contextMenu(screen.getByText('套餐 1'))
    fireEvent.keyDown(screen.getByRole('menuitem'), { key: 'Escape' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(onDeletePackage).not.toHaveBeenCalled()
    expect(onInspectUsage).not.toHaveBeenCalled()
  })

  it('右键排期时明确删除范围为整个套餐，并按实际 ID 删除', () => {
    const { onDeletePackage } = view({
      scheduledPeriods: [{ startsAt: '2099-08-01T00:00:00.000Z', expiresAt: '2099-08-31T00:00:00.000Z', limit: 1000 }],
    })
    fireEvent.contextMenu(screen.getByText('套餐 1 · 续费期 1'))
    fireEvent.click(screen.getByRole('menuitem', { name: '删除套餐' }))
    expect(screen.getByRole('dialog', { name: '确认删除套餐 1？' })).toHaveTextContent('所有续费期')
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }))
    expect(onDeletePackage).toHaveBeenCalledExactlyOnceWith('license')
  })

  it('失效套餐的原删除按钮也需要确认', () => {
    const { onDeletePackage } = view({
      packages: [{
        ...base.packages[0],
        id: 'revoked-license',
        status: 'revoked',
        message: '该套餐已在管理端停止，本地 TinyPNG Token 已删除。',
      }],
    })
    fireEvent.click(screen.getByRole('button', { name: /失效套餐/ }))
    fireEvent.click(screen.getByRole('button', { name: '删除套餐 1的本地记录' }))
    expect(onDeletePackage).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }))
    expect(onDeletePackage).toHaveBeenCalledExactlyOnceWith('revoked-license')
  })

  it('有效套餐不显示删除操作', () => {
    view()
    expect(screen.queryByRole('button', { name: /删除套餐/ })).not.toBeInTheDocument()
  })

  it('待激活的新套餐需要用户手动激活，且不会被当作续费排期', () => {
    const { onActivatePendingPackage } = view({
      packages: [
        base.packages[0],
        {
          id: 'pending-license',
          status: 'pending',
          used: 0,
          limit: 10000,
          startsAt: null,
          expiresAt: null,
          scheduledPeriods: [],
        },
      ],
    })
    expect(screen.getByText('待激活')).toBeInTheDocument()
    expect(screen.getByText('手动激活后开始计时')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '激活套餐' }))
    expect(onActivatePendingPackage).toHaveBeenCalledWith('pending-license')
  })
})
