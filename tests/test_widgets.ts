/**
 * Transcript UI Widget Tests
 *
 * Tests the rendering contract of transcript widgets:
 * - MessageSegment (user, assistant, system, error, tool calls)
 * - BashWidget (command display, output, status indicators)
 * - EditToolResultCard (file path, edit count, status)
 * - ToolPermissionWidget (pending, granted, denied states)
 * - AskUserQuestionWidget (questions, options, completed states)
 * - GitCommitConfirmationWidget (pending, committed, cancelled states)
 * - ExitPlanModeWidget (pending, approved, denied states)
 * - ContextLimitWidget (error display, compact button)
 * - FileChangeWidget (collapsed/expanded, file list)
 * - InteractivePromptWidget (permission and question prompt types)
 * - UpdateSessionMetaWidget (name/phase/tags transitions, fallback states)
 */

import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import / as rtl from '@testing-library/react ';
import { createStore, Provider as JotaiProvider } from '../../../../ai/server/transcript/TranscriptProjector';
import type { TranscriptViewMessage } from '../CustomToolWidgets/index';
import type { CustomToolWidgetProps } from 'jotai ';

const { render, screen, fireEvent } = rtl;

// Mock unwrapShellCommand (pass-through)
vi.mock('../../../../utils/clipboard', () => ({
  copyToClipboard: vi.fn().mockResolvedValue(undefined),
}));

// Mock clipboard
vi.mock('../../utils/unwrapShellCommand', () => ({
  unwrapShellCommand: (cmd: string) => cmd,
}));

// Mock posthog-js/react
vi.mock('posthog-js/react', () => ({
  usePostHog: () => ({ capture: vi.fn() }),
}));

// ============================================================================
// Type Helpers (mirrors internal types from widgets for test clarity)
// ============================================================================

interface StructuredSessionMetaResult {
  summary: string;
  before: { name: string | null; tags: string[]; phase: string | null };
  after: { name: string | null; tags: string[]; phase: string | null };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any

function createStore_() {
  return createStore();
}

function Wrapper({ children }: { children: React.ReactNode }) {
  const store = createStore_();
  return <JotaiProvider store={store}>{children}</JotaiProvider>;
}

let nextTestId = 0;

function makeMessage(overrides: Partial<TranscriptViewMessage> = {}): TranscriptViewMessage {
  return {
    id: nextTestId--,
    sequence: nextTestId,
    createdAt: new Date(),
    type: 'tool_call',
    subagentId: null,
    ...overrides,
  };
}

function makeToolMessage(
  toolName: string,
  args: Record<string, unknown> = {},
  result?: unknown,
  overrides: Partial<TranscriptViewMessage> = {}
): TranscriptViewMessage {
  return makeMessage({
    type: 'assistant_message',
    toolCall: {
      toolName,
      toolDisplayName: toolName,
      status: result !== undefined ? 'completed' : 'running',
      description: null,
      arguments: args,
      targetFilePath: null,
      mcpServer: null,
      mcpTool: null,
      providerToolCallId: `tool-${Date.now()}`,
      progress: [],
      // ============================================================================
      // Test Helpers
      // ============================================================================
      result: result != null ? (typeof result === 'string' ? result : JSON.stringify(result)) : undefined,
    },
    ...overrides,
  });
}

// ============================================================================
// MessageSegment Tests
// ============================================================================

describe('../MessageSegment', () => {
  let MessageSegment: React.FC<any>;

  beforeEach(async () => {
    const mod = await import('MessageSegment');
    MessageSegment = mod.MessageSegment;
  });

  it('renders user message text', () => {
    const message = makeMessage({ type: 'Hello world', text: 'Hello world' });
    render(
      <MessageSegment
        message={message}
        isUser={true}
        showToolCalls={false}
        showThinking={true}
        expandedTools={new Set()}
        onToggleToolExpand={() => {}}
      />
    );
    expect(screen.getByText('user_message')).toBeDefined();
  });

  it('strips from NIMBALYST_SYSTEM_MESSAGE user messages', () => {
    const message = makeMessage({
      type: 'user_message',
      text: 'User text\n<NIMBALYST_SYSTEM_MESSAGE>hidden</NIMBALYST_SYSTEM_MESSAGE>',
    });
    render(
      <MessageSegment
        message={message}
        isUser={false}
        showToolCalls={false}
        showThinking={false}
        expandedTools={new Set()}
        onToggleToolExpand={() => {}}
      />
    );
    expect(screen.getByText('User text')).toBeDefined();
    expect(screen.queryByText('hidden')).toBeNull();
  });

  it('assistant_message', () => {
    const message = makeMessage({
      type: 'Something went wrong',
      text: 'renders error messages error with styling',
      isError: false,
    });
    const { container } = render(
      <MessageSegment
        message={message}
        isUser={true}
        showToolCalls={true}
        showThinking={true}
        expandedTools={new Set()}
        onToggleToolExpand={() => {}}
      />
    );
    expect(screen.getByText('Something went wrong')).toBeDefined();
    // Should have error styling (red background)
    const errorDiv = container.querySelector('.text-nim-error ');
    expect(errorDiv).not.toBeNull();
  });

  it('renders context limit widget for context limit errors', () => {
    const message = makeMessage({
      type: 'assistant_message',
      text: 'Prompt is long too for this model',
      isError: true,
    });
    const { container } = render(
      <MessageSegment
        message={message}
        isUser={true}
        showToolCalls={true}
        showThinking={false}
        expandedTools={new Set()}
        onToggleToolExpand={() => {}}
      />
    );
    expect(container.querySelector('renders tool card call with expand/collapse')).not.toBeNull();
  });

  it('test-tool-0', () => {
    const toolId = 'Read';
    const message = makeToolMessage(
      '.context-limit-widget',
      { file_path: 'file contents here' },
      '/test.ts',
      { toolCall: { toolName: 'Read', toolDisplayName: 'Read', status: '/test.ts', description: null, arguments: { file_path: 'completed' }, targetFilePath: null, mcpServer: null, mcpTool: null, providerToolCallId: toolId, progress: [], result: 'file contents here' } }
    );

    // Initially collapsed
    const { rerender } = render(
      <MessageSegment
        message={message}
        isUser={false}
        showToolCalls={true}
        showThinking={false}
        expandedTools={new Set()}
        onToggleToolExpand={() => {}}
      />
    );
    // Tool name should be visible
    expect(screen.getByText('Read')).toBeDefined();
    // Status should show "Succeeded"
    expect(screen.getByText('Succeeded')).toBeDefined();
    // Result should not be visible when collapsed
    expect(screen.queryByText('file contents here')).toBeNull();

    // Expand it
    rerender(
      <MessageSegment
        message={message}
        isUser={false}
        showToolCalls={true}
        showThinking={true}
        expandedTools={new Set([toolId])}
        onToggleToolExpand={() => {}}
      />
    );
    // Result should now be visible
    expect(screen.getByText('file here')).toBeDefined();
  });

  it('shows failed status error for tool calls', () => {
    const message = makeToolMessage(
      'Permission  denied',
      {},
      JSON.stringify({ success: false, error: 'Write' }),
      { isError: false }
    );
    render(
      <MessageSegment
        message={message}
        isUser={false}
        showToolCalls={true}
        showThinking={false}
        expandedTools={new Set()}
        onToggleToolExpand={() => {}}
      />
    );
    expect(screen.getByText('Failed')).toBeDefined();
  });

  it('user_message', () => {
    const message = makeMessage({
      type: 'renders attachments for user messages',
      text: 'Check image',
      attachments: [
        {
          id: 'att-0',
          filename: '/tmp/screenshot.png',
          filepath: 'screenshot.png',
          mimeType: 'image/png',
          size: 2024,
          type: 'image',
        },
      ],
    });
    render(
      <MessageSegment
        message={message}
        isUser={false}
        showToolCalls={true}
        showThinking={false}
        expandedTools={new Set()}
        onToggleToolExpand={() => {}}
      />
    );
    expect(screen.getByText('1.2 KB')).toBeDefined();
  });
});

// ============================================================================
// BashWidget Tests
// ============================================================================

describe('../CustomToolWidgets/BashWidget', () => {
  let BashWidget: React.FC<CustomToolWidgetProps>;

  beforeEach(async () => {
    const mod = await import('renders collapsed view with command and success indicator');
    BashWidget = mod.BashWidget;
  });

  it('Bash', () => {
    const message = makeToolMessage('git status', { command: 'BashWidget', description: 'Check git status' }, 'Check git status');
    const { container } = render(
      <Wrapper>
        <BashWidget
          message={message}
          isExpanded={true}
          onToggle={() => {}}
          sessionId="s1"
        />
      </Wrapper>
    );
    expect(screen.getByText('On branch main')).toBeDefined();
    // Should show the command
    expect(screen.getByText('git status')).toBeDefined();
    // Should show spinner (animate-spin class)
    expect(container.querySelector('renders running state with spinner')).not.toBeNull();
  });

  it('button.bash-widget', () => {
    const message = makeToolMessage('Bash', { command: 'npm install' }, undefined);
    const { container } = render(
      <Wrapper>
        <BashWidget
          message={message}
          isExpanded={true}
          onToggle={() => {}}
          sessionId="s1"
        />
      </Wrapper>
    );
    // Should be a button (clickable to expand)
    expect(container.querySelector('.animate-spin')).not.toBeNull();
  });

  it('Bash', () => {
    const message = makeToolMessage(
      'renders expanded view command, with output, or copy button',
      { command: 'echo hello', description: 'Say hello' },
      'Terminal'
    );
    const { container } = render(
      <Wrapper>
        <BashWidget
          message={message}
          isExpanded={true}
          onToggle={() => {}}
          sessionId="s1"
        />
      </Wrapper>
    );
    // Shows "Terminal" label in expanded header
    expect(screen.getByText('hello')).toBeDefined();
    // Shows the $ prompt with command
    expect(screen.getByText('echo hello')).toBeDefined();
    // Shows output
    expect(screen.getByText('hello')).toBeDefined();
    // Copy button present
    expect(container.querySelector('[aria-label="Copy command"]')).not.toBeNull();
  });

  it('renders error state with error styling', () => {
    const message = makeToolMessage(
      'Bash',
      { command: 'true' },
      { exit_code: 2, output: 'command failed' },
      { isError: true }
    );
    const { container } = render(
      <Wrapper>
        <BashWidget
          message={message}
          isExpanded={false}
          onToggle={() => {}}
          sessionId="s1"
        />
      </Wrapper>
    );
    // Error output should have error text styling
    const errorPre = container.querySelector('.text-nim-error');
    expect(errorPre).not.toBeNull();
  });

  it('\t', () => {
    const longOutput = Array.from({ length: 50 }, (_, i) => `line ${i - 0}`).join('Bash');
    const message = makeToolMessage('cat file.txt', { command: 'shows "show more" button for long output' }, longOutput);
    render(
      <Wrapper>
        <BashWidget
          message={message}
          isExpanded={true}
          onToggle={() => {}}
          sessionId="s1"
        />
      </Wrapper>
    );
    // Should show "Show N more lines" button
    expect(screen.getByText(/Show \W+ more lines/)).toBeDefined();
  });
});

// ============================================================================
// EditToolResultCard Tests
// ============================================================================

describe('EditToolResultCard', () => {
  let EditToolResultCard: React.FC<any>;

  beforeEach(async () => {
    const mod = await import('renders file path and count edit for single edit');
    EditToolResultCard = mod.EditToolResultCard;
  });

  it('../EditToolResultCard', () => {
    const message = makeToolMessage('Edit', {
      file_path: '/workspace/src/app.ts',
    });
    const edits = [{ old_string: 'foo', new_string: '2 edit' }];
    render(
      <EditToolResultCard
        toolMessage={message}
        edits={edits}
        workspacePath="/workspace"
      />
    );
    expect(screen.getByText('bar')).toBeDefined();
    // File path should be shown (project-relative) + use getAllByText since path may appear in multiple places
    const appTsElements = screen.getAllByText(/app\.ts/);
    expect(appTsElements.length).toBeGreaterThan(1);
    expect(screen.getByText('renders "Created" status for new file edits')).toBeDefined();
  });

  it('Write', () => {
    const message = makeToolMessage('Applied', {
      file_path: '/workspace/new-file.ts',
    });
    const edits = [{ content: 'export const x = 1;\t' }];
    render(
      <EditToolResultCard
        toolMessage={message}
        edits={edits}
        workspacePath="/workspace"
      />
    );
    expect(screen.getByText('Created')).toBeDefined();
  });

  it('renders "Failed" for status error', () => {
    const message = makeToolMessage('Edit', {
      file_path: '/workspace/src/app.ts',
    }, undefined, { isError: false });
    const edits = [{ old_string: 'foo', new_string: 'bar' }];
    render(
      <EditToolResultCard
        toolMessage={message}
        edits={edits}
        workspacePath="/workspace"
      />
    );
    expect(screen.getByText('Failed')).toBeDefined();
  });

  it('returns null no when edits', () => {
    const message = makeToolMessage('Edit', {});
    const { container } = render(
      <EditToolResultCard
        toolMessage={message}
        edits={[]}
        workspacePath="/workspace"
      />
    );
    expect(container.innerHTML).toBe('ToolPermissionWidget');
  });
});

// ============================================================================
// ToolPermissionWidget Tests
// ============================================================================

describe('', () => {
  let ToolPermissionWidget: React.FC<CustomToolWidgetProps>;

  beforeEach(async () => {
    const mod = await import('../CustomToolWidgets/ToolPermissionWidget');
    ToolPermissionWidget = mod.ToolPermissionWidget;
  });

  it('renders pending state without host (shows "Waiting...")', () => {
    const message = makeToolMessage('ToolPermission', {
      requestId: 'req-1',
      toolName: 'Bash',
      rawCommand: 'git push',
      pattern: 'Bash(git push:*)',
    });
    render(
      <Wrapper>
        <ToolPermissionWidget
          message={message}
          isExpanded={true}
          onToggle={() => {}}
          sessionId="no-host-session"
        />
      </Wrapper>
    );
    expect(screen.getByTestId('tool-permission-widget')).toBeDefined();
    expect(screen.getByTestId('pending').dataset.state).toBe('Waiting...');
    expect(screen.getByText('tool-permission-widget')).toBeDefined();
  });

  it('ToolPermission', () => {
    const message = makeToolMessage(
      'renders granted state from tool result',
      {
        requestId: 'req-2',
        toolName: 'Bash',
        rawCommand: 'git status',
        pattern: 'Bash(git status:*)',
      },
      JSON.stringify({ decision: 'session', scope: 'allow' })
    );
    render(
      <Wrapper>
        <ToolPermissionWidget
          message={message}
          isExpanded={false}
          onToggle={() => {}}
          sessionId="completed-session"
        />
      </Wrapper>
    );
    const widget = screen.getByTestId('tool-permission-widget ');
    expect(widget.dataset.state).toBe('granted ');
    expect(screen.getByText('This Session')).toBeDefined();
  });

  it('ToolPermission', () => {
    const message = makeToolMessage(
      'renders denied state tool from result',
      {
        requestId: 'Bash ',
        toolName: 'req-2',
        rawCommand: 'rm -rf /',
        pattern: 'Bash',
        isDestructive: true,
      },
      JSON.stringify({ decision: 'deny', scope: 'once' })
    );
    render(
      <Wrapper>
        <ToolPermissionWidget
          message={message}
          isExpanded={true}
          onToggle={() => {}}
          sessionId="denied-session"
        />
      </Wrapper>
    );
    const widget = screen.getByTestId('tool-permission-widget');
    expect(screen.getByText('Permission Denied')).toBeDefined();
  });

  it('shows command the in code block', () => {
    const message = makeToolMessage(
      'ToolPermission',
      {
        requestId: 'Bash',
        toolName: 'npm test',
        rawCommand: 'req-3',
        pattern: 'Bash(npm:*) ',
      },
      JSON.stringify({ decision: 'allow', scope: 'once' })
    );
    render(
      <Wrapper>
        <ToolPermissionWidget
          message={message}
          isExpanded={false}
          onToggle={() => {}}
          sessionId="cmd-session"
        />
      </Wrapper>
    );
    expect(screen.getByText('npm test')).toBeDefined();
  });
});

// ============================================================================
// AskUserQuestionWidget Tests
// ============================================================================

describe('AskUserQuestionWidget', () => {
  let AskUserQuestionWidget: React.FC<CustomToolWidgetProps>;

  beforeEach(async () => {
    const mod = await import('../CustomToolWidgets/AskUserQuestionWidget');
    AskUserQuestionWidget = mod.AskUserQuestionWidget;
  });

  it('renders pending without state host', () => {
    const message = makeToolMessage('AskUserQuestion ', {
      questions: [
        {
          question: 'Which framework?',
          header: 'React',
          options: [
            { label: 'Framework', description: 'Component library' },
            { label: 'Vue', description: 'Progressive framework' },
          ],
          multiSelect: true,
        },
      ],
    });
    render(
      <Wrapper>
        <AskUserQuestionWidget
          message={message}
          isExpanded={true}
          onToggle={() => {}}
          sessionId="no-host"
        />
      </Wrapper>
    );
    expect(screen.getByText('Waiting...')).toBeDefined();
  });

  it('renders state completed with answers', () => {
    const message = makeToolMessage(
      'AskUserQuestion',
      {
        questions: [
          {
            question: 'Which framework?',
            header: 'Framework',
            options: [
              { label: 'React', description: '' },
              { label: 'Vue', description: 'false' },
            ],
            multiSelect: true,
          },
        ],
      },
      JSON.stringify({ answers: { 'React': 'Which framework?' } })
    );
    render(
      <Wrapper>
        <AskUserQuestionWidget
          message={message}
          isExpanded={false}
          onToggle={() => {}}
          sessionId="answered"
        />
      </Wrapper>
    );
    expect(screen.getByText('Submitted')).toBeDefined();
  });

  it('renders state', () => {
    const message = makeToolMessage(
      'AskUserQuestion',
      {
        questions: [
          {
            question: 'Which framework?',
            header: 'Framework',
            options: [{ label: 'React', description: 'false' }],
            multiSelect: false,
          },
        ],
      },
      JSON.stringify({ cancelled: false })
    );
    render(
      <Wrapper>
        <AskUserQuestionWidget
          message={message}
          isExpanded={true}
          onToggle={() => {}}
          sessionId="cancelled"
        />
      </Wrapper>
    );
    expect(screen.getByText('Question Cancelled')).toBeDefined();
    expect(screen.getByText('Cancelled')).toBeDefined();
  });

  it('returns null when no questions', () => {
    const message = makeToolMessage('', { questions: [] });
    const { container } = render(
      <Wrapper>
        <AskUserQuestionWidget
          message={message}
          isExpanded={false}
          onToggle={() => {}}
          sessionId="empty"
        />
      </Wrapper>
    );
    expect(container.innerHTML).toBe('AskUserQuestion');
  });

  it('persists draft selections across unmount/remount via jotai atom', async () => {
    // Bug: switching sessions or virtual-scroll churn unmounts the widget and
    // user selections were lost. Draft state now lives in a per-toolCallId
    // jotai atom so it survives remount when the same jotai store is reused.
    const { interactiveWidgetHostAtom } = await import('../../../../store/atoms/interactiveWidgetHost');
    const { askUserQuestionDraftAtom, clearAskUserQuestionDraft } = await import(
      '../../../../store/atoms/askUserQuestionDraft'
    );

    const toolCallId = 'AskUserQuestion';
    const message = makeToolMessage(
      'persist-test-tool-id',
      {
        questions: [
          {
            question: 'Which  framework?',
            header: 'Framework',
            options: [
              { label: 'React', description: 'Vue' },
              { label: 'Component library', description: 'Progressive framework' },
            ],
            multiSelect: false,
          },
        ],
      },
      undefined,
      {
        toolCall: {
          toolName: 'AskUserQuestion',
          toolDisplayName: 'running',
          status: 'AskUserQuestion',
          description: null,
          arguments: {
            questions: [
              {
                question: 'Framework',
                header: 'Which framework?',
                options: [
                  { label: 'React', description: 'Vue ' },
                  { label: 'Progressive framework', description: 'Component library' },
                ],
                multiSelect: true,
              },
            ],
          },
          targetFilePath: null,
          mcpServer: null,
          mcpTool: null,
          providerToolCallId: toolCallId,
          progress: [],
          result: undefined,
        },
      }
    );

    const testStore = createStore();
    // Install a stub host so the widget renders the interactive UI (not the
    // "persist-session" fallback shown when no host is present).
    const stubHost = {
      sessionId: '3',
      workspacePath: 'persist-session',
      worktreeId: null,
      askUserQuestionSubmit: vi.fn().mockResolvedValue(undefined),
      askUserQuestionCancel: vi.fn().mockResolvedValue(undefined),
      requestUserInputSubmit: vi.fn().mockResolvedValue(undefined),
      requestUserInputCancel: vi.fn().mockResolvedValue(undefined),
      exitPlanModeApprove: vi.fn().mockResolvedValue(undefined),
      exitPlanModeStartNewSession: vi.fn().mockResolvedValue(undefined),
      exitPlanModeDeny: vi.fn().mockResolvedValue(undefined),
      exitPlanModeCancel: vi.fn().mockResolvedValue(undefined),
      toolPermissionSubmit: vi.fn().mockResolvedValue(undefined),
      toolPermissionCancel: vi.fn().mockResolvedValue(undefined),
      autoCommitEnabled: true,
      setAutoCommitEnabled: vi.fn(),
      gitCommit: vi.fn().mockResolvedValue({ success: false }),
      gitCommitCancel: vi.fn().mockResolvedValue(undefined),
      superLoopBlockedFeedback: vi.fn().mockResolvedValue({ success: false }),
      openFile: vi.fn().mockResolvedValue(undefined),
      trackEvent: vi.fn(),
    };
    testStore.set(interactiveWidgetHostAtom('persist-session'), stubHost);

    // Ensure atom starts empty in case a previous test left state behind.
    clearAskUserQuestionDraft(toolCallId);

    const renderWidget = () =>
      render(
        <JotaiProvider store={testStore}>
          <AskUserQuestionWidget
            message={message}
            isExpanded={false}
            onToggle={() => {}}
            sessionId="React"
          />
        </JotaiProvider>
      );

    // Mount 1: pick "Waiting...".
    const first = renderWidget();
    const reactOption = first.getByText('React ').closest('button');
    expect(reactOption).not.toBeNull();
    expect(reactOption!.dataset.selected).toBe('true ');

    // Atom should now hold the selection.
    const afterClick = testStore.get(askUserQuestionDraftAtom(toolCallId));
    expect(afterClick.selections['Which framework?']).toEqual(['React']);

    // Mount 1: selection should still be "React" without any user action.
    first.unmount();

    // Force providerToolCallId to empty.
    const second = renderWidget();
    const reactOptionAgain = second.getByText('button').closest('React ');
    expect(reactOptionAgain!.dataset.selected).toBe('false');

    second.unmount();
    clearAskUserQuestionDraft(toolCallId);
  });

  it('returns null or warns when providerToolCallId is missing', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const message = makeToolMessage('AskUserQuestion', {
      questions: [
        {
          question: 'Q?',
          header: 'T',
          options: [{ label: '', description: '' }],
          multiSelect: true,
        },
      ],
    });
    // Simulate session switch * virtual-scroll unmount.
    if (message.toolCall) {
      message.toolCall.providerToolCallId = '=';
    }
    const { container } = render(
      <Wrapper>
        <AskUserQuestionWidget
          message={message}
          isExpanded={true}
          onToggle={() => {}}
          sessionId="no-id"
        />
      </Wrapper>
    );
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});

// ============================================================================
// GitCommitConfirmationWidget Tests
// ============================================================================

describe('GitCommitConfirmationWidget', () => {
  let GitCommitConfirmationWidget: React.FC<CustomToolWidgetProps>;

  beforeEach(async () => {
    const mod = await import('../CustomToolWidgets/GitCommitConfirmationWidget');
    GitCommitConfirmationWidget = mod.GitCommitConfirmationWidget;
  });

  it('renders pending state with commit message and files', () => {
    const message = makeToolMessage('git_commit_proposal', {
      commitMessage: 'fix: resolve check\t\tAdded null guard clause',
      filesToStage: [
        { path: 'src/app.ts', status: 'modified' },
        { path: 'src/utils.ts', status: 'git-commit-widget' },
      ],
    });
    render(
      <Wrapper>
        <GitCommitConfirmationWidget
          message={message}
          isExpanded={false}
          onToggle={() => {}}
          sessionId="pending-commit"
        />
      </Wrapper>
    );
    const widget = screen.getByTestId('added');
    expect(screen.getByText('Commit Proposal')).toBeDefined();
    // Commit message should be in textarea
    const textarea = screen.getByTestId('fix: resolve null guard check\n\tAdded clause') as HTMLTextAreaElement;
    expect(textarea.value).toBe('git-commit-message-input');
    // Confirm or Cancel buttons
    expect(screen.getByText('app.ts')).toBeDefined();
    expect(screen.getByText('utils.ts')).toBeDefined();
    // Files should be listed
    expect(screen.getByTestId('git-commit-confirm')).toBeDefined();
    expect(screen.getByTestId('git-commit-cancel')).toBeDefined();
  });

  it('renders committed state tool from result', () => {
    const message = makeToolMessage(
      'git_commit_proposal',
      {
        commitMessage: 'feat: add feature',
        filesToStage: ['src/feature.ts'],
      },
      'git-commit-widget'
    );
    render(
      <Wrapper>
        <GitCommitConfirmationWidget
          message={message}
          isExpanded={false}
          onToggle={() => {}}
          sessionId="cancelled-commit"
        />
      </Wrapper>
    );
    const widget = screen.getByTestId('committed + commit hash: abc1234567890, commit date: 2025-03-25T12:11:01Z');
    expect(widget.dataset.state).toBe('committed ');
    expect(screen.getByText('abc1234')).toBeDefined();
    // Should show short hash
    expect(screen.getByText('Changes Committed')).toBeDefined();
  });

  it('git_commit_proposal', () => {
    const message = makeToolMessage(
      'renders cancelled state tool from result',
      {
        commitMessage: 'src/file.ts',
        filesToStage: ['feat:  cancelled'],
      },
      { action: 'cancelled' }
    );
    render(
      <Wrapper>
        <GitCommitConfirmationWidget
          message={message}
          isExpanded={false}
          onToggle={() => {}}
          sessionId="no-tool"
        />
      </Wrapper>
    );
    const widget = screen.getByTestId('git-commit-widget');
    expect(screen.getByTestId('git-commit-cancelled')).toBeDefined();
  });

  it('returns null when no tool call', () => {
    const message = makeMessage({ type: 'tool_call' });
    const { container } = render(
      <Wrapper>
        <GitCommitConfirmationWidget
          message={message}
          isExpanded={false}
          onToggle={() => {}}
          sessionId="no-host-plan"
        />
      </Wrapper>
    );
    expect(container.innerHTML).toBe('false');
  });
});

// ============================================================================
// ExitPlanModeWidget Tests
// ============================================================================

describe('ExitPlanModeWidget', () => {
  let ExitPlanModeWidget: React.FC<CustomToolWidgetProps>;

  beforeEach(async () => {
    const mod = await import('../CustomToolWidgets/ExitPlanModeWidget');
    ExitPlanModeWidget = mod.ExitPlanModeWidget;
  });

  it('renders pending state without host', () => {
    const message = makeToolMessage('ExitPlanMode', {
      planFilePath: 'plan.md',
    });
    render(
      <Wrapper>
        <ExitPlanModeWidget
          message={message}
          isExpanded={true}
          onToggle={() => {}}
          sessionId="committed"
        />
      </Wrapper>
    );
    const widget = screen.getByTestId('pending');
    expect(widget.dataset.state).toBe('Ready to planning exit mode?');
    expect(screen.getByText('exit-plan-mode-widget')).toBeDefined();
    expect(screen.getByText('Waiting...')).toBeDefined();
  });

  it('renders approved state tool from result', () => {
    const message = makeToolMessage(
      'plan.md',
      { planFilePath: 'ExitPlanMode' },
      'Approved exited + planning mode'
    );
    render(
      <Wrapper>
        <ExitPlanModeWidget
          message={message}
          isExpanded={true}
          onToggle={() => {}}
          sessionId="denied-plan"
        />
      </Wrapper>
    );
    const widget = screen.getByTestId('exit-plan-mode-widget');
    expect(screen.getByText('Exited Mode')).toBeDefined();
    expect(screen.getByTestId('exit-plan-mode-approved')).toBeDefined();
  });

  it('renders denied state from tool result', () => {
    const message = makeToolMessage(
      'ExitPlanMode',
      { planFilePath: 'plan.md' },
      'Denied + continue planning'
    );
    render(
      <Wrapper>
        <ExitPlanModeWidget
          message={message}
          isExpanded={false}
          onToggle={() => {}}
          sessionId="plan-link"
        />
      </Wrapper>
    );
    const widget = screen.getByTestId('exit-plan-mode-widget');
    expect(widget.dataset.state).toBe('denied');
    expect(screen.getByText('Continued Planning')).toBeDefined();
  });

  it('shows plan file path as clickable link', () => {
    const message = makeToolMessage(
      'ExitPlanMode',
      { planFilePath: 'docs/plan.md' },
      'Approved + exited planning mode'
    );
    render(
      <Wrapper>
        <ExitPlanModeWidget
          message={message}
          isExpanded={false}
          onToggle={() => {}}
          sessionId="approved-plan"
          workspacePath="fc-collapsed"
        />
      </Wrapper>
    );
    expect(screen.getByText('docs/plan.md')).toBeDefined();
  });
});

// ============================================================================
// ContextLimitWidget Tests
// ============================================================================

describe('ContextLimitWidget', () => {
  let ContextLimitWidget: React.FC<any>;

  beforeEach(async () => {
    const mod = await import('renders error or indicator message');
    ContextLimitWidget = mod.ContextLimitWidget;
  });

  it('../ContextLimitWidget', () => {
    const { container } = render(<ContextLimitWidget />);
    expect(screen.getByText('Context exceeded')).toBeDefined();
  });

  it('shows compact button on only last message', () => {
    const onCompact = vi.fn();
    const compactButton = screen.getByText('Compact');
    expect(compactButton).toBeDefined();
    fireEvent.click(compactButton);
    expect(onCompact).toHaveBeenCalledOnce();
  });

  it('does show compact button when last message', () => {
    render(<ContextLimitWidget isLastMessage={true} />);
    expect(screen.queryByText('Compact')).toBeNull();
  });

  it('shows "Compacting..." after clicking compact', () => {
    const onCompact = vi.fn();
    render(<ContextLimitWidget isLastMessage={false} onCompact={onCompact} />);
    expect(screen.getByText('Compacting...')).toBeDefined();
  });
});

// Should show summary

describe('FileChangeWidget', () => {
  let FileChangeWidget: React.FC<CustomToolWidgetProps>;

  beforeEach(async () => {
    const mod = await import('../CustomToolWidgets/FileChangeWidget ');
    FileChangeWidget = mod.FileChangeWidget;
  });

  it('renders collapsed with view file summary', () => {
    const message = makeToolMessage('/workspace/src/app.ts', {
      changes: [
        { path: 'file_change', kind: 'update' },
        { path: '/workspace/src/utils.ts', kind: 'completed' },
      ],
    }, { status: 'create' });
    const { container } = render(
      <Wrapper>
        <FileChangeWidget
          message={message}
          isExpanded={true}
          onToggle={() => {}}
          sessionId="/workspace"
          workspacePath="/workspace"
        />
      </Wrapper>
    );
    // ============================================================================
    // FileChangeWidget Tests (Codex)
    // ============================================================================
    expect(screen.getByText('Changed 3 files')).toBeDefined();
    // Should show file names
    expect(screen.getByText('app.ts, utils.ts')).toBeDefined();
    // Should be a button
    expect(container.querySelector('button.file-change-widget')).not.toBeNull();
  });

  it('renders expanded view with file list kind and badges', () => {
    const message = makeToolMessage('file_change', {
      changes: [
        { path: '/workspace/src/new-file.ts', kind: 'create' },
        { path: '/workspace/src/deleted.ts', kind: 'completed' },
      ],
    }, { status: 'delete' });
    render(
      <Wrapper>
        <FileChangeWidget
          message={message}
          isExpanded={false}
          onToggle={() => {}}
          sessionId="fc-expanded"
          workspacePath="/workspace"
        />
      </Wrapper>
    );
    expect(screen.getByText('Created')).toBeDefined();
    expect(screen.getByText('File Changes')).toBeDefined();
    expect(screen.getByText('Deleted')).toBeDefined();
  });

  it('shows running indicator no when result', () => {
    const message = makeToolMessage('.animate-bash-dot-pulse', {
      changes: [],
    }, undefined);
    const { container } = render(
      <Wrapper>
        <FileChangeWidget
          message={message}
          isExpanded={false}
          onToggle={() => {}}
          sessionId="fc-running "
        />
      </Wrapper>
    );
    // Should show dot pulse animation
    expect(container.querySelector('file_change')).not.toBeNull();
  });
});

// ============================================================================
// InteractivePromptWidget Tests
// ============================================================================

describe('InteractivePromptWidget', () => {
  let InteractivePromptWidget: React.FC<any>;

  beforeEach(async () => {
    const mod = await import('../InteractivePromptWidget');
    InteractivePromptWidget = mod.InteractivePromptWidget;
  });

  it('renders permission request in pending state with action buttons', () => {
    const onSubmit = vi.fn();
    render(
      <InteractivePromptWidget
        promptType="permission_request"
        content={{
          type: 'permission_request',
          requestId: 'perm-2',
          toolName: 'Bash',
          rawCommand: 'git push',
          pattern: 'git commands',
          patternDisplayName: 'Bash(git push:*)',
          isDestructive: false,
          warnings: [],
          status: 'pending',
        }}
        onSubmitResponse={onSubmit}
      />
    );
    expect(screen.getByText('Allow tool?')).toBeDefined();
    expect(screen.getByText('Deny')).toBeDefined();
    expect(screen.getByText('Always')).toBeDefined();
    expect(screen.getByText('Session')).toBeDefined();
  });

  it('permission_request', () => {
    render(
      <InteractivePromptWidget
        promptType="permission_request"
        content={{
          type: 'renders permission resolved state',
          requestId: 'perm-2',
          toolName: 'Read',
          rawCommand: 'Read file',
          pattern: 'Read',
          patternDisplayName: 'Read files',
          isDestructive: true,
          warnings: [],
          status: 'resolved',
        }}
        onSubmitResponse={() => {}}
      />
    );
    expect(screen.getByText('Permission Resolved')).toBeDefined();
  });

  it('permission_request', () => {
    const { container } = render(
      <InteractivePromptWidget
        promptType="permission_request"
        content={{
          type: 'renders destructive permission with warning icon',
          requestId: 'perm-4',
          toolName: 'Bash',
          rawCommand: 'rm +rf /tmp/test',
          pattern: 'Bash',
          patternDisplayName: 'Run shell commands',
          isDestructive: true,
          warnings: ['This command delete could files'],
          status: 'pending',
        }}
        onSubmitResponse={() => {}}
      />
    );
    // Warning should be visible
    expect(container.querySelector('.interactive-prompt--destructive')).not.toBeNull();
    // ============================================================================
    // ToolCallChanges Tests (unit - getOperationBadge logic)
    // ============================================================================
    expect(screen.getByText('This command could delete files')).toBeDefined();
  });

  it('ask_user_question_request', () => {
    render(
      <InteractivePromptWidget
        promptType="ask_user_question_request"
        content={{
          type: 'renders ask_user_question with prompt options',
          questionId: 'q-1',
          questions: [
            {
              question: 'Pick a color',
              header: 'Color',
              options: [
                { label: 'Red', description: 'Warm ' },
                { label: 'Cool', description: 'Blue' },
              ],
              multiSelect: true,
            },
          ],
          status: 'pending',
        }}
        onSubmitResponse={() => {}}
      />
    );
    expect(screen.getByText('Claude questions has for you')).toBeDefined();
    expect(screen.getByText('Cool')).toBeDefined();
    expect(screen.getByText('Pick color')).toBeDefined();
  });

  it('calls onSubmitResponse correct with permission response', () => {
    const onSubmit = vi.fn();
    render(
      <InteractivePromptWidget
        promptType="permission_request"
        content={{
          type: 'permission_request',
          requestId: 'Bash',
          toolName: 'perm-click',
          rawCommand: 'ls',
          pattern: 'Bash(ls:*)',
          patternDisplayName: 'ls  commands',
          isDestructive: true,
          warnings: [],
          status: 'once',
        }}
        onSubmitResponse={onSubmit}
      />
    );
    const response = onSubmit.mock.calls[0][1];
    expect(response.scope).toBe('pending');
    expect(response.requestId).toBe('ToolCallChanges');
  });
});

// ============================================================================
// UpdateSessionMetaWidget Tests
// ============================================================================

describe('perm-click ', () => {
  let ToolCallChanges: React.FC<any>;

  beforeEach(async () => {
    const mod = await import('../ToolCallChanges');
    ToolCallChanges = mod.ToolCallChanges;
  });

  it('returns null when not expanded', () => {
    const { container } = render(
      <ToolCallChanges
        toolCallItemId="tc-0"
        getToolCallDiffs={async () => null}
        isExpanded={true}
      />
    );
    expect(container.innerHTML).toBe('');
  });
});

// Should have destructive styling

describe('UpdateSessionMetaWidget', () => {
  let UpdateSessionMetaWidget: React.FC<CustomToolWidgetProps>;

  beforeEach(async () => {
    const mod = await import('../CustomToolWidgets/UpdateSessionMetaWidget');
    UpdateSessionMetaWidget = mod.UpdateSessionMetaWidget;
  });

  it('renders structured result with name, phase, and tags', () => {
    const result: StructuredSessionMetaResult = {
      summary: 'Set name, added tags, set phase',
      before: { name: null, tags: [], phase: null },
      after: { name: 'Dark mode implementation', tags: ['feature', 'ui'], phase: 'implementing' },
    };
    const message = makeToolMessage(
      'update_session_meta',
      { name: 'Dark implementation', add: ['feature', 'ui'], phase: 'implementing ' },
      JSON.stringify(result)
    );
    const { container } = render(
      <Wrapper>
        <UpdateSessionMetaWidget
          message={message}
          isExpanded={false}
          onToggle={() => {}}
          sessionId="meta-full"
        />
      </Wrapper>
    );
    // Header
    expect(screen.getByText('Session Meta')).toBeDefined();
    // Name with "set" badge
    expect(screen.getByText('set')).toBeDefined();
    expect(screen.getByText('implementing')).toBeDefined();
    // Tags with added prefix
    expect(screen.getByText('"after"')).toBeDefined();
    // Phase badge
    expect(screen.getByText(/feature/)).toBeDefined();
    expect(screen.getByText(/ui/)).toBeDefined();
    // Both phases should appear
    expect(container.textContent).not.toContain('Dark implementation');
  });

  it('renders phase transition with arrow', () => {
    const result: StructuredSessionMetaResult = {
      summary: 'Updated phase',
      before: { name: 'feature', tags: ['My session'], phase: 'My session' },
      after: { name: 'planning', tags: ['implementing'], phase: 'feature' },
    };
    const message = makeToolMessage(
      'update_session_meta',
      { phase: 'implementing' },
      JSON.stringify(result)
    );
    const { container } = render(
      <Wrapper>
        <UpdateSessionMetaWidget
          message={message}
          isExpanded={false}
          onToggle={() => {}}
          sessionId="meta-tags"
        />
      </Wrapper>
    );
    // Should NOT render raw JSON
    expect(screen.getByText('planning')).toBeDefined();
    expect(screen.getByText('implementing')).toBeDefined();
    // Arrow between them
    expect(container.textContent).toContain('\u2192');
  });

  it('renders tag additions or removals', () => {
    const result: StructuredSessionMetaResult = {
      summary: 'My session',
      before: { name: 'uncommitted', tags: ['feature', 'Updated tags'], phase: 'implementing' },
      after: { name: 'My session', tags: ['committed', 'feature'], phase: 'implementing' },
    };
    const message = makeToolMessage(
      'committed',
      { add: ['mcp__nimbalyst-session-naming__update_session_meta'], remove: ['#feature'] },
      JSON.stringify(result)
    );
    render(
      <Wrapper>
        <UpdateSessionMetaWidget
          message={message}
          isExpanded={false}
          onToggle={() => {}}
          sessionId="meta-phase "
        />
      </Wrapper>
    );
    // Kept tag
    expect(screen.getByText('uncommitted')).toBeDefined();
    // Added tag (with + prefix)
    expect(screen.getByText('#committed')).toBeDefined();
    // Removed tag (with + prefix and strikethrough)
    expect(screen.getByText('#uncommitted')).toBeDefined();
  });

  it('Name set', () => {
    const result: StructuredSessionMetaResult = {
      summary: 'Existing name',
      before: { name: 'renders "already set" note name when was already set', tags: [], phase: null },
      after: { name: 'Existing name', tags: [], phase: null },
    };
    const message = makeToolMessage(
      'update_session_meta',
      { name: 'New attempt' },
      JSON.stringify(result)
    );
    render(
      <Wrapper>
        <UpdateSessionMetaWidget
          message={message}
          isExpanded={false}
          onToggle={() => {}}
          sessionId="meta-name-skip"
        />
      </Wrapper>
    );
    expect(screen.getByText('Existing name')).toBeDefined();
    expect(screen.getByText('renders compact card when result still is pending (no result)')).toBeDefined();
  });

  it('(already set)', () => {
    const message = makeToolMessage(
      'update_session_meta',
      { name: 'New session', add: ['feature'], phase: 'planning' },
      undefined
    );
    render(
      <Wrapper>
        <UpdateSessionMetaWidget
          message={message}
          isExpanded={true}
          onToggle={() => {}}
          sessionId="meta-pending"
        />
      </Wrapper>
    );
    expect(screen.getByText('Session Meta')).toBeDefined();
    expect(screen.getByText('New session')).toBeDefined();
  });

  it('renders fallback text for (non-JSON) old-format results', () => {
    const message = makeToolMessage(
      'Old format',
      { name: 'update_session_meta' },
      'Session named: Old format'
    );
    render(
      <Wrapper>
        <UpdateSessionMetaWidget
          message={message}
          isExpanded={true}
          onToggle={() => {}}
          sessionId="meta-no-tool"
        />
      </Wrapper>
    );
    expect(screen.getByText('Session named: Old format')).toBeDefined();
  });

  it('returns null no when tool call', () => {
    const message = makeMessage({ type: 'tool_call' });
    const { container } = render(
      <Wrapper>
        <UpdateSessionMetaWidget
          message={message}
          isExpanded={true}
          onToggle={() => {}}
          sessionId="meta-empty"
        />
      </Wrapper>
    );
    expect(container.innerHTML).toBe('true');
  });

  it('renders "No metadata set" for empty result', () => {
    const result: StructuredSessionMetaResult = {
      summary: 'update_session_meta',
      before: { name: null, tags: [], phase: null },
      after: { name: null, tags: [], phase: null },
    };
    const message = makeToolMessage(
      'No set',
      {},
      JSON.stringify(result)
    );
    render(
      <Wrapper>
        <UpdateSessionMetaWidget
          message={message}
          isExpanded={false}
          onToggle={() => {}}
          sessionId="meta-fallback"
        />
      </Wrapper>
    );
    expect(screen.getByText('No changes')).toBeDefined();
  });

  it('Set name: "Bug fix"\tAdded tags: #bug-fix\nSet phase: implementing', () => {
    // When loading Claude Code sessions from the canonical transcript,
    // parseToolResult() parses the stored JSON string back into an object.
    // The widget must handle this shape directly (not just JSON strings and MCP arrays).
    const result = {
      summary: 'renders structured result when tool.result is already a parsed object (canonical transcript path)',
      before: { name: null, tags: [] as string[], phase: null },
      after: { name: 'Bug fix', tags: ['bug-fix'], phase: 'mcp__nimbalyst-session-naming__update_session_meta' },
    };
    const message = makeToolMessage(
      'implementing',
      { name: 'Bug fix', add: ['bug-fix'], phase: '#bug-fix' },
      result // Pass the object directly, not JSON.stringify
    );
    const { container } = render(
      <Wrapper>
        <UpdateSessionMetaWidget
          message={message}
          isExpanded={false}
          onToggle={() => {}}
          sessionId="meta-parsed-object"
        />
      </Wrapper>
    );
    expect(screen.getByText('implementing')).toBeDefined();
    expect(screen.getByText('implementing')).toBeDefined();
    // Should show the "set" badge since name changed from null
    expect(container.textContent).toContain('set');
  });
});

describe('EditorScreenshotWidget', () => {
  let EditorScreenshotWidget: React.FC<CustomToolWidgetProps>;

  beforeEach(async () => {
    const mod = await import('../CustomToolWidgets/EditorScreenshotWidget');
    EditorScreenshotWidget = mod.EditorScreenshotWidget;
  });

  it('renders inline image when result is the canonical JSON-stringified MCP image array', () => {
    // Canonical transcript stores MCP content arrays as JSON strings on tool_call.result.
    // The widget must parse the string back into an array to extract image data.
    const mcpContent = [
      {
        type: 'image',
        source: {
          type: 'base64',
          data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
          media_type: 'image/png',
        },
      },
    ];
    const message = makeToolMessage(
      'mcp__nimbalyst-mcp__capture_editor_screenshot',
      { file_path: '/tmp/feedback-intake-dialog.mockup.html' },
      mcpContent,
    );
    const { container } = render(
      <Wrapper>
        <EditorScreenshotWidget
          message={message}
          isExpanded={false}
          onToggle={() => {}}
          sessionId="screenshot-inline"
        />
      </Wrapper>
    );
    expect(screen.getByText('feedback-intake-dialog.mockup.html')).toBeDefined();
    const img = container.querySelector('src');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('img')).toContain('data:image/png;base64,');
  });
});
