import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import type { MorningBriefing, Task } from '../api/types'
import {
  buildWaveEnvelope,
  smoothWaveBars,
  WAVE_SMOOTHING_FACTOR,
} from '@/services/voiceCapture'
import { MorningBriefingCard } from './MorningBriefingCard'
import { CaptureBar } from './CaptureBar'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  delete (window as unknown as Record<string, unknown>).SpeechRecognition
  delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition
})

const sampleTask: Task = {
  id: 101,
  title: '完成评审 PPT',
  notes: null,
  firstStep: '先写 3 页大纲',
  important: true,
  urgent: true,
  quadrant: 'Q1',
  plannedDate: '2026-12-07',
  repeat: { freq: 'never', rrule: null },
  subtasks: [],
  estimateMinutes: 30,
  reminder: { preset: 'off', minutesBefore: null, notifyAt: null },
  due: { preset: 'none', date: null, at: null },
  tags: [],
  dependsOn: [],
  order: 0,
  status: 'TODO',
  postponeCount: 0,
  startedAt: null,
  completedAt: null,
  createdAt: '2026-12-06T08:00:00Z',
  updatedAt: '2026-12-06T08:00:00Z',
}

const sampleBriefing: MorningBriefing = {
  exists: true,
  date: '2026-12-07',
  tier: 'ACTIVE_RHYTHM',
  headline: '先守住今天最关键的 1 件事，其余负担果断做减法。',
  yesterdaySummary: '昨天完成 3 项 · 专注 45 分钟',
  focusItems: [
    {
      taskId: 101,
      title: '完成评审 PPT',
      quadrant: 'Q1',
      firstStep: '先写 3 页大纲',
      reason: '关键交付物，优先清理',
    },
  ],
  deferItems: [
    {
      taskId: 202,
      title: '整理书签',
      quadrant: 'Q4',
      action: 'POSTPONE_TOMORROW',
      reason: '低优先事项，今天先挪开',
    },
  ],
  engineMode: 'DEMO_FALLBACK',
  model: 'lumina-demo-heuristic-v1',
  generatedAt: '2026-12-07T01:00:00Z',
}

describe('MorningBriefingCard', () => {
  it('generates briefing from compact strip when not yet created', async () => {
    const genSpy = vi
      .spyOn(api, 'generateMorningBriefing')
      .mockResolvedValue(sampleBriefing)
    const onUpdated = vi.fn()

    render(
      <MorningBriefingCard
        date="2026-12-07"
        briefing={null}
        tasks={[sampleTask]}
        onUpdated={onUpdated}
        onStartFocus={vi.fn()}
        onTasksChanged={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /生成简报/ }))
    await waitFor(() => {
      expect(genSpy).toHaveBeenCalledWith('2026-12-07', false)
      expect(onUpdated).toHaveBeenCalledWith(sampleBriefing)
    })
  })

  it('triggers focus and one-click postpone subtraction action', async () => {
    const postponeSpy = vi
      .spyOn(api, 'taskAction')
      .mockResolvedValue({ ...sampleTask, id: 202 })
    const onStartFocus = vi.fn()
    const onTasksChanged = vi.fn()

    render(
      <MorningBriefingCard
        date="2026-12-07"
        briefing={sampleBriefing}
        tasks={[sampleTask]}
        onUpdated={vi.fn()}
        onStartFocus={onStartFocus}
        onTasksChanged={onTasksChanged}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /专注/ }))
    expect(onStartFocus).toHaveBeenCalledWith(sampleTask)

    fireEvent.click(screen.getByRole('button', { name: '顺延明天' }))
    await waitFor(() => {
      expect(postponeSpy).toHaveBeenCalledWith(202, 'postpone')
      expect(onTasksChanged).toHaveBeenCalled()
    })
    expect(screen.getByText('已减负')).toBeTruthy()
  })
})

describe('Voice input waveform & CaptureBar', () => {
  it('computes symmetric center-peaked envelope and 0.25 EMA frame smoothing', () => {
    const env = buildWaveEnvelope(27)
    expect(env).toHaveLength(27)
    expect(env[13]).toBeGreaterThan(env[0])
    expect(env[13]).toBeGreaterThan(env[26])
    expect(env[0]).toBeCloseTo(env[26], 4)

    const smoothed = smoothWaveBars([0, 0], [1, 0.8], 16.67, WAVE_SMOOTHING_FACTOR)
    expect(smoothed[0]).toBeCloseTo(0.25, 2)
    expect(smoothed[1]).toBeCloseTo(0.2, 2)
  })

  it('requests mic permission, shows 27-bar waveform with dual-tone transcript, collapses in 200ms and leaves text editable', async () => {
    const stopTrack = vi.fn()
    const mockStream = {
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue(mockStream),
      },
    })

    const recognitionEvents: {
      emitResult: (e: unknown) => void
    } = {
      emitResult: () => {},
    }

    class FakeSpeechRecognition {
      lang = 'zh-CN'
      continuous = true
      interimResults = true
      maxAlternatives = 1
      onresult: ((e: unknown) => void) | null = null
      onerror: ((e: unknown) => void) | null = null
      onend: (() => void) | null = null
      start() {
        recognitionEvents.emitResult = (e: unknown) => {
          this.onresult?.(e)
        }
      }
      stop() {
        this.onend?.()
      }
      abort() {}
    }

    ;(window as unknown as Record<string, unknown>).SpeechRecognition =
      FakeSpeechRecognition

    const parseSpy = vi.spyOn(api, 'aiCaptureParse')

    render(<CaptureBar onCreated={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: '语音闪念直达四象限' }))

    // 权限通过后展开波形面板并提示「请说话」
    expect(await screen.findByText('请说话')).toBeTruthy()
    expect(document.querySelectorAll('.voice-wave-bar')).toHaveLength(27)

    // 模拟流式实时识别：已确认主色 + 未确认略淡
    recognitionEvents.emitResult({
      resultIndex: 0,
      results: [
        { isFinal: true, 0: { transcript: '今晚整理架构文档' } },
        { isFinal: false, 0: { transcript: '再约一下评审' } },
      ],
    })

    expect(await screen.findByText('今晚整理架构文档')).toHaveClass(
      'voice-transcript__confirmed',
    )
    expect(screen.getByText('再约一下评审')).toHaveClass(
      'voice-transcript__interim',
    )

    // 点击停止：竖条 200ms 收回、释放音轨、文字留在输入框可编辑且不自动调 AI 拆解
    fireEvent.click(screen.getByRole('button', { name: '停止' }))
    expect(stopTrack).toHaveBeenCalled()

    await waitFor(() => {
      expect(screen.queryByRole('status', { name: '语音输入波形与实时转写' })).toBeNull()
    })

    const input = screen.getByLabelText('AI 自然语言拆解输入') as HTMLInputElement
    expect(input.value).toBe('今晚整理架构文档再约一下评审')
    expect(parseSpy).not.toHaveBeenCalled()
  })
})
