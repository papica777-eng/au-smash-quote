<script lang="ts">
  import { askAssistantWithServer } from '../lib/apiClient';
  import type { AssistantAction } from '../lib/apiClient';

  interface Props {
    variant: 'obsidian' | 'workbench';
    context: 'landing' | 'app';
    activeTab?: string;
    tier?: string;
    onNavigateTab?: (tab: string) => void;
    onOpenAuth?: (tab: 'trial' | 'key' | 'buy' | 'login') => void;
    onOpenFeedback?: () => void;
  }

  let {
    variant,
    context,
    activeTab = 'editor',
    tier = '',
    onNavigateTab,
    onOpenAuth,
    onOpenFeedback,
  }: Props = $props();

  interface ChatMsg {
    id: string;
    role: 'user' | 'assistant';
    text: string;
    actions?: AssistantAction[];
    source?: string;
    guardrailTriggered?: boolean;
  }

  let open = $state(false);
  let input = $state('');
  let busy = $state(false);
  let messages = $state<ChatMsg[]>([]);

  const starterChips = $derived(
    context === 'app'
      ? [
          'What do I do on this step?',
          'How does Capricorn PDF audit work?',
          'Is my workshop AI memory private?',
          'How do I export to Xero or Court Pack?',
        ]
      : [
          'Pricing & 14-day free trial',
          'Works with iBodyshop / EstImage?',
          'How does Capricorn PDF audit work?',
          'Can AI see behind bumpers?',
        ]
  );

  function parseInlineSegments(line: string): Array<{ bold: boolean; text: string }> {
    const out: Array<{ bold: boolean; text: string }> = [];
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    for (const p of parts) {
      if (!p) continue;
      if (p.startsWith('**') && p.endsWith('**') && p.length > 4) {
        out.push({ bold: true, text: p.slice(2, -2) });
      } else {
        out.push({ bold: false, text: p.replace(/`/g, '') });
      }
    }
    return out;
  }

  async function sendQuestion(rawText: string) {
    const q = rawText.trim();
    if (!q || busy) return;
    input = '';
    messages = [
      ...messages,
      { id: `u-${Date.now()}`, role: 'user', text: q },
    ];
    busy = true;
    try {
      const res = await askAssistantWithServer({
        question: q,
        context,
        activeTab,
      });
      messages = [
        ...messages,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          actions: res.actions || [],
          source: res.source,
          guardrailTriggered: Boolean(res.guardrailTriggered),
        },
      ];
    } finally {
      busy = false;
    }
  }

  function handleAction(act: AssistantAction) {
    if (act.type === 'tab' && onNavigateTab) {
      onNavigateTab(act.target);
      return;
    }
    if (act.type === 'auth' && onOpenAuth) {
      const validTabs = ['trial', 'key', 'buy', 'login'] as const;
      const t = validTabs.includes(act.target as (typeof validTabs)[number])
        ? (act.target as 'trial' | 'key' | 'buy' | 'login')
        : 'trial';
      open = false;
      onOpenAuth(t);
      return;
    }
    if (act.type === 'feedback' && onOpenFeedback) {
      open = false;
      onOpenFeedback();
      return;
    }
    if (act.type === 'url' && typeof window !== 'undefined') {
      if (act.target.startsWith('http')) {
        window.open(act.target, '_blank', 'noopener');
      } else {
        window.location.href = act.target;
      }
    }
  }

  function handleSubmit(e: Event) {
    e.preventDefault();
    void sendQuestion(input);
  }
</script>

<div
  class="aq-guide no-print"
  class:aq-guide--obsidian={variant === 'obsidian'}
  class:aq-guide--workbench={variant === 'workbench'}
>
  {#if open}
    <section class="aq-guide__panel" role="dialog" aria-label="AQ Guide — AutoQuote AU Assistant">
      <header class="aq-guide__head">
        <div>
          <div class="aq-guide__title">
            <span class="aq-guide__dot"></span>
            AQ Guide
            <span class="aq-guide__tag">{context === 'app' ? `${tier || 'USER'} · ${activeTab.toUpperCase()}` : 'GROUNDED AU AI'}</span>
          </div>
          <div class="aq-guide__sub">Strictly scoped to AutoQuote AU · Zero hallucination</div>
        </div>
        <button
          type="button"
          class="aq-guide__close"
          aria-label="Close AQ Guide"
          onclick={() => (open = false)}
        >
          ✕
        </button>
      </header>

      <div class="aq-guide__body">
        {#if messages.length === 0}
          <div class="aq-guide__msg aq-guide__msg--assistant">
            <p>
              G'day! I'm <strong>AQ Guide</strong> — trained strictly on AutoQuote AU's real workflow, pricing, Capricorn PDF auditing, OEM parts lookup, and privacy rules.
            </p>
            <div class="aq-guide__chips">
              {#each starterChips as chip}
                <button
                  type="button"
                  class="aq-guide__chip"
                  onclick={() => void sendQuestion(chip)}
                >
                  {chip}
                </button>
              {/each}
            </div>
          </div>
        {:else}
          {#each messages as m (m.id)}
            <div
              class="aq-guide__msg"
              class:aq-guide__msg--user={m.role === 'user'}
              class:aq-guide__msg--assistant={m.role === 'assistant'}
              class:aq-guide__msg--guard={m.guardrailTriggered}
            >
              {#each m.text.split('\n') as line}
                {#if line.trim()}
                  <p>
                    {#each parseInlineSegments(line) as seg}
                      {#if seg.bold}<strong>{seg.text}</strong>{:else}{seg.text}{/if}
                    {/each}
                  </p>
                {/if}
              {/each}
              {#if m.actions && m.actions.length > 0}
                <div class="aq-guide__actions">
                  {#each m.actions as act}
                    <button
                      type="button"
                      class="aq-guide__action"
                      onclick={() => handleAction(act)}
                    >
                      {act.label} →
                    </button>
                  {/each}
                </div>
              {/if}
            </div>
          {/each}
          {#if busy}
            <div class="aq-guide__msg aq-guide__msg--assistant">
              <p class="aq-guide__typing">Checking AutoQuote AU guide…</p>
            </div>
          {/if}
        {/if}
      </div>

      <form class="aq-guide__form" onsubmit={handleSubmit}>
        <input
          class="aq-guide__input"
          type="text"
          maxlength="400"
          bind:value={input}
          placeholder="Ask about a step, Capricorn PDF, parts, pricing…"
          aria-label="Ask AQ Guide"
        />
        <button type="submit" class="aq-guide__send" disabled={busy || !input.trim()}>
          Send
        </button>
      </form>
    </section>
  {/if}

  <button
    type="button"
    class="aq-guide__fab"
    aria-expanded={open}
    aria-label="Open AQ Guide assistant"
    onclick={() => (open = !open)}
  >
    <span class="aq-guide__dot"></span>
    <span>{open ? 'Hide Guide' : 'AQ Guide'}</span>
  </button>
</div>

<style lang="scss">
  .aq-guide {
    position: fixed;
    right: 18px;
    bottom: 18px;
    z-index: 820;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 10px;
    font-family: 'Inter', system-ui, -apple-system, sans-serif;

    &__fab {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 10px 16px;
      border-radius: 999px;
      font-size: 0.82rem;
      font-weight: 700;
      letter-spacing: -0.01em;
      cursor: pointer;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
      transition: transform 0.15s ease, filter 0.15s ease;

      &:hover {
        transform: translateY(-1px);
        filter: brightness(1.06);
      }
    }

    &__dot {
      display: inline-block;
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #10b981;
      box-shadow: 0 0 8px rgba(16, 185, 129, 0.75);
      flex-shrink: 0;
    }

    &__panel {
      width: min(370px, calc(100vw - 24px));
      max-height: min(520px, calc(100vh - 96px));
      display: flex;
      flex-direction: column;
      border-radius: 14px;
      overflow: hidden;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.5);
    }

    &__head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 8px;
      padding: 12px 14px;
    }

    &__title {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 0.88rem;
      font-weight: 700;
    }

    &__tag {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 0.62rem;
      font-weight: 600;
      letter-spacing: 0.06em;
      padding: 2px 6px;
      border-radius: 4px;
    }

    &__sub {
      font-size: 0.7rem;
      margin-top: 2px;
    }

    &__close {
      background: none;
      border: none;
      cursor: pointer;
      font-size: 0.9rem;
      padding: 2px 6px;
      border-radius: 6px;
    }

    &__body {
      flex: 1;
      overflow-y: auto;
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    &__msg {
      padding: 10px 12px;
      border-radius: 10px;
      font-size: 0.8rem;
      line-height: 1.48;

      p {
        margin: 0 0 6px;
        &:last-child {
          margin-bottom: 0;
        }
      }

      &--user {
        align-self: flex-end;
        max-width: 86%;
      }

      &--assistant {
        align-self: flex-start;
        max-width: 96%;
      }
    }

    &__typing {
      opacity: 0.7;
      font-style: italic;
    }

    &__chips,
    &__actions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 8px;
    }

    &__chip,
    &__action {
      border-radius: 7px;
      font-size: 0.72rem;
      font-weight: 600;
      padding: 5px 9px;
      cursor: pointer;
      text-align: left;
    }

    &__form {
      display: flex;
      gap: 6px;
      padding: 10px 12px;
    }

    &__input {
      flex: 1;
      min-width: 0;
      padding: 8px 10px;
      border-radius: 8px;
      font-size: 0.8rem;
      outline: none;
    }

    &__send {
      border: none;
      border-radius: 8px;
      padding: 0 13px;
      font-size: 0.78rem;
      font-weight: 700;
      cursor: pointer;

      &:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
    }

    /* Obsidian Enterprise Theme (LandingHome) */
    &--obsidian {
      .aq-guide__fab {
        background: rgba(12, 15, 21, 0.94);
        color: #f8fafc;
        border: 1px solid rgba(245, 158, 11, 0.45);
        backdrop-filter: blur(12px);
      }

      .aq-guide__panel {
        background: #0b0e14;
        border: 1px solid rgba(255, 255, 255, 0.12);
        color: #e2e8f0;
      }

      .aq-guide__head {
        background: #0f131b;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      }

      .aq-guide__tag {
        background: rgba(245, 158, 11, 0.12);
        color: #fbbf24;
        border: 1px solid rgba(245, 158, 11, 0.3);
      }

      .aq-guide__sub,
      .aq-guide__close {
        color: #94a3b8;
      }

      .aq-guide__msg--user {
        background: #f59e0b;
        color: #050608;
        font-weight: 600;
      }

      .aq-guide__msg--assistant {
        background: rgba(255, 255, 255, 0.05);
        border: 1px solid rgba(255, 255, 255, 0.08);
        color: #e2e8f0;
      }

      .aq-guide__msg--guard {
        border-color: rgba(245, 158, 11, 0.45);
      }

      .aq-guide__chip {
        background: rgba(255, 255, 255, 0.04);
        border: 1px solid rgba(255, 255, 255, 0.12);
        color: #cbd5e1;

        &:hover {
          border-color: rgba(245, 158, 11, 0.6);
          color: #ffffff;
        }
      }

      .aq-guide__action {
        background: rgba(245, 158, 11, 0.14);
        border: 1px solid rgba(245, 158, 11, 0.45);
        color: #fbbf24;
      }

      .aq-guide__form {
        border-top: 1px solid rgba(255, 255, 255, 0.08);
        background: #0f131b;
      }

      .aq-guide__input {
        background: #06080c;
        border: 1px solid rgba(255, 255, 255, 0.14);
        color: #f8fafc;
      }

      .aq-guide__send {
        background: #f59e0b;
        color: #050608;
      }
    }

    /* Clean Light Workbench Theme (SmashQuoteApp) */
    &--workbench {
      .aq-guide__fab {
        background: #0f172a;
        color: #ffffff;
        border: 1px solid #334155;
      }

      .aq-guide__panel {
        background: #ffffff;
        border: 1px solid #cbd5e1;
        color: #0f172a;
      }

      .aq-guide__head {
        background: #f8fafc;
        border-bottom: 1px solid #e2e8f0;
      }

      .aq-guide__tag {
        background: #e0f2fe;
        color: #0369a1;
        border: 1px solid #bae6fd;
      }

      .aq-guide__sub,
      .aq-guide__close {
        color: #64748b;
      }

      .aq-guide__msg--user {
        background: #0f172a;
        color: #ffffff;
      }

      .aq-guide__msg--assistant {
        background: #f1f5f9;
        border: 1px solid #e2e8f0;
        color: #0f172a;
      }

      .aq-guide__msg--guard {
        border-color: #f59e0b;
        background: #fffbeb;
      }

      .aq-guide__chip {
        background: #ffffff;
        border: 1px solid #cbd5e1;
        color: #334155;

        &:hover {
          border-color: #0284c7;
          color: #0f172a;
        }
      }

      .aq-guide__action {
        background: #0f172a;
        border: 1px solid #0f172a;
        color: #ffffff;
      }

      .aq-guide__form {
        border-top: 1px solid #e2e8f0;
        background: #f8fafc;
      }

      .aq-guide__input {
        background: #ffffff;
        border: 1px solid #cbd5e1;
        color: #0f172a;
      }

      .aq-guide__send {
        background: #0f172a;
        color: #ffffff;
      }
    }
  }
</style>
