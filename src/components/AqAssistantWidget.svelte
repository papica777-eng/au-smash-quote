<script lang="ts">
  import { onMount } from 'svelte';
  import { askAssistantWithServer } from '../lib/apiClient';
  import type { AssistantAction, AssistantWorkflowState } from '../lib/apiClient';

  interface Props {
    variant: 'obsidian' | 'workbench';
    context: 'landing' | 'app';
    activeTab?: string;
    tier?: string;
    workflowState?: AssistantWorkflowState;
    openTrigger?: number;
    onNavigateTab?: (tab: string) => void;
    onOpenAuth?: (tab: 'trial' | 'key' | 'buy' | 'login') => void;
    onOpenFeedback?: () => void;
  }

  let {
    variant,
    context,
    activeTab = 'editor',
    tier = '',
    workflowState,
    openTrigger = 0,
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

  type CoachStepId = 'editor' | 'auditor' | 'parts' | 'photos' | 'print' | 'history';

  interface CoachStepDef {
    id: CoachStepId;
    num: number;
    shortEn: string;
    shortBg: string;
    titleEn: string;
    titleBg: string;
    goalEn: string;
    goalBg: string;
    tipsEn: string[];
    tipsBg: string[];
    askPromptEn: string;
    askPromptBg: string;
  }

  const COACH_STEPS: CoachStepDef[] = [
    {
      id: 'editor',
      num: 1,
      shortEn: 'Vehicle',
      shortBg: 'Кола',
      titleEn: 'Vehicle Details & Estimate Setup',
      titleBg: 'Данни за автомобила и начало на оценката',
      goalEn: 'Enter the vehicle make/model, Rego or 17-character VIN so the AU decoder and labour rules lock in cleanly.',
      goalBg: 'Въведи марка/модел, Rego или 17-символен VIN, за да се заредят правилно декодерът и нормите за труд.',
      tipsEn: [
        'Paste a 17-char VIN to auto-decode AU makes (incl. Toyota, Ford, Chery, Geely).',
        'Review NTAR/LTAR or AS 5732 EV labour lines and 2K paint materials.',
        'Lock "Sup #1 Snapshot" before strip-down to track supplemental diffs later.',
      ],
      tipsBg: [
        'Постави 17-символен VIN за автоматично разпознаване на марка и модел.',
        'Прегледай часовете NTAR/LTAR или EV труд и материалите за 2K боя.',
        'Заключи „Sup #1 Snapshot“ преди разглобяване, за да следиш разликите.',
      ],
      askPromptEn: 'Walk me through Step 1 for my current estimate and tell me what is still missing.',
      askPromptBg: 'Обясни ми Стъпка 1 за текущата ми оценка и ми кажи какво още липсва.',
    },
    {
      id: 'auditor',
      num: 2,
      shortEn: 'Audit',
      shortBg: 'Одит',
      titleEn: 'Insurer Offer & Capricorn PDF Audit',
      titleBg: 'Проверка на оферта и Capricorn / Pentana PDF',
      goalEn: 'Upload a dealer PDF quote to split List RRP vs Trade Net margin, flag EX CHINA / NO ETA delays, and check 6 AU insurer write-off thresholds.',
      goalBg: 'Качи дилърски PDF от Capricorn или Pentana, за да видиш разликата List RRP vs Trade Net и да засечеш забавени части EX CHINA / NO ETA.',
      tipsEn: [
        'Drop a Capricorn / Pentana PDF — or click the built-in Geely #300468A sample.',
        'Check the 6-Insurer Write-Off & Salvage Break-Even panel for WOVR risk.',
        'No dealer PDF yet? Skip straight to Step 3 (OEM Parts) or Step 4 (Photos).',
      ],
      tipsBg: [
        'Качи Capricorn / Pentana PDF или зареди готовия пример Geely #300468A.',
        'Провери панела за тотална щета (6 AU застрахователя и WOVR).',
        'Ако нямаш PDF оферта, премини направо към Стъпка 3 (Части) или Стъпка 4 (Снимки).',
      ],
      askPromptEn: 'How should I use Step 2 (Capricorn PDF Auditor & WOVR check) on this job?',
      askPromptBg: 'Как да използвам Стъпка 2 (Capricorn PDF одит и WOVR) за този случай?',
    },
    {
      id: 'parts',
      num: 3,
      shortEn: 'Parts',
      shortBg: 'Части',
      titleEn: 'OEM & Aftermarket Parts Lookup',
      titleBg: 'Търсене на OEM и алтернативни части',
      goalEn: 'Search 163 AU makes, 2,047 models and live eBay AU listings with automatic OEM/MPN serial extraction and add parts directly to your quote.',
      goalBg: 'Търси в 163 марки, 2 047 модела и живи обяви от eBay AU с автоматично извличане на OEM/MPN номера и добави части към оценката.',
      tipsEn: [
        'Your private workshop learned prices appear first (100% isolated to your account).',
        'Filter between Genuine OEM, Aftermarket, and Recycled AU wrecker parts.',
        'Click "+ Add" on any listing to push the price and part number into Step 1.',
      ],
      tipsBg: [
        'Твоите лични запомнени цени се показват първи (100% изолирани за твоя сервиз).',
        'Филтрирай между оригинални (OEM), алтернативни (Aftermarket) и употребявани.',
        'Натисни „+ Add“, за да прехвърлиш цената и номера директно в оценката.',
      ],
      askPromptEn: 'How do I find and add the best OEM/MPN part prices in Step 3 for this quote?',
      askPromptBg: 'Как да намеря и добавя най-добрите OEM/MPN части в Стъпка 3 за тази оценка?',
    },
    {
      id: 'photos',
      num: 4,
      shortEn: 'AI Scan',
      shortBg: 'Снимки',
      titleEn: 'Photos & AI Damage Auto-Quote',
      titleBg: 'Снимки и AI Авто-оценка на щетите',
      goalEn: 'Upload yard photos or scan the Mobile QR Yard Capture code. AI detects visible damaged panels and maps live AU parts into Step 1.',
      goalBg: 'Качи снимки на щетите или сканирай QR кода от телефона си. AI разпознава видимите панели и прехвърля части + труд в Стъпка 1.',
      tipsEn: [
        'Take clear front/rear/side corner shots in daylight for best panel detection.',
        'AI checks visible surfaces only — always inspect behind bumpers during strip-down.',
        'Click "Apply AI-Assessed Panels to Quote" to populate Step 1 automatically.',
      ],
      tipsBg: [
        'Снимай ясно от ъгъл на дневна светлина за най-точно разпознаване на панелите.',
        'AI вижда само външните повърхности — винаги проверявай зад бронята при разглобяване.',
        'Натисни „Apply AI-Assessed Panels to Quote“, за да попълниш Стъпка 1 автоматично.',
      ],
      askPromptEn: 'Explain how to scan photos in Step 4 and apply AI results to my estimate.',
      askPromptBg: 'Обясни ми как да сканирам снимки в Стъпка 4 и да прехвърля AI резултата в оценката.',
    },
    {
      id: 'print',
      num: 5,
      shortEn: 'PDF',
      shortBg: 'Финален',
      titleEn: 'Generate Final A4 Document & Exports',
      titleBg: 'Генериране на финален A4 документ и експорти',
      goalEn: 'Review your live totals (exact integer-cent 10% GST), pick Repair Estimate, ATO Tax Invoice, or Court Pack, and save the A4 PDF or export CSV.',
      goalBg: 'Прегледай крайните суми (с точен 10% GST), избери Оценка, ATO Данъчна фактура или Court Pack и запази A4 PDF или Xero/MYOB CSV.',
      tipsEn: [
        'Switch between Repair Estimate, ATO Tax Invoice, and Court / Letter of Demand Pack.',
        'Click "Print / Save PDF Now" → choose "Save as PDF" (A4 portrait, margins default).',
        'Use Xero CSV, MYOB CSV, or DMS CSV for 1-click accounting import.',
      ],
      tipsBg: [
        'Превключи между Repair Estimate, ATO Tax Invoice и Court / Letter of Demand Pack.',
        'Натисни „Print / Save PDF Now“ → избери „Save as PDF“ (формат A4).',
        'Използвай Xero CSV, MYOB CSV или DMS CSV за директен счетоводен експорт.',
      ],
      askPromptEn: 'Check if my estimate is ready to generate the final A4 PDF / ATO Tax Invoice on Step 5.',
      askPromptBg: 'Провери дали оценката ми е готова за генериране на финален A4 PDF / ATO Tax Invoice в Стъпка 5.',
    },
    {
      id: 'history',
      num: 6,
      shortEn: 'Archive',
      shortBg: 'Архив',
      titleEn: 'Saved Quotes Archive & Cloud Sync',
      titleBg: 'Архив на офертите и Cloud Sync',
      goalEn: 'Keep every completed job backed up across devices, clone repeat repairs in 1 click, or export JSON archives.',
      goalBg: 'Всички готови оценки се пазят синхронизирани между устройствата ти. Можеш да клонираш стара оценка или да запазиш JSON архив.',
      tipsEn: [
        'Cloud Sync saves your quotes and ABN automatically across your workshop PCs.',
        'Clone any past estimate as a template for similar vehicles.',
        'Download JSON backups anytime for permanent local records.',
      ],
      tipsBg: [
        'Cloud Sync пази оценките и ABN автоматично на всички твои устройства.',
        'Клонирай стара оценка като шаблон за подобен автомобил.',
        'Изтегли JSON бекъп по всяко време за постоянен локален архив.',
      ],
      askPromptEn: 'How do Saved Quotes Archive, Cloud Sync, and JSON backups work in Step 6?',
      askPromptBg: 'Как работят Архивът, Cloud Sync и JSON бекъпът в Стъпка 6?',
    },
  ];

  let open = $state(false);
  let mode = $state<'coach' | 'ask'>('coach');
  let lang = $state<'en' | 'bg'>('en');
  let input = $state('');
  let busy = $state(false);
  let messages = $state<ChatMsg[]>([]);
  let lastTrigger = 0;

  onMount(() => {
    if (typeof window !== 'undefined') {
      const savedLang = window.localStorage.getItem('aq_guide_lang');
      if (savedLang === 'bg' || savedLang === 'en') lang = savedLang;
    }
    if (context === 'landing') mode = 'ask';
  });

  $effect(() => {
    if (openTrigger > 0 && openTrigger !== lastTrigger) {
      lastTrigger = openTrigger;
      open = true;
      mode = context === 'app' ? 'coach' : 'ask';
    }
  });

  function setLang(next: 'en' | 'bg') {
    lang = next;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('aq_guide_lang', next);
    }
  }

  const currentStepIdx = $derived.by(() => {
    const idx = COACH_STEPS.findIndex((s) => s.id === activeTab);
    return idx >= 0 ? idx : 0;
  });

  const currentStep = $derived(COACH_STEPS[currentStepIdx]);

  function isStepDone(stepId: CoachStepId): boolean {
    if (!workflowState) return false;
    switch (stepId) {
      case 'editor':
        return Boolean(workflowState.hasVehicle && (workflowState.hasVin || workflowState.hasRego));
      case 'auditor':
        return Boolean((workflowState.partsCount || 0) > 0);
      case 'parts':
        return Boolean((workflowState.partsCount || 0) > 0);
      case 'photos':
        return Boolean((workflowState.photosCount || 0) > 0);
      case 'print':
        return Boolean(
          workflowState.hasVehicle &&
            ((workflowState.partsCount || 0) > 0 || (workflowState.labourCount || 0) > 0) &&
            workflowState.hasWorkshopAbn
        );
      case 'history':
        return Boolean((workflowState.savedCount || 0) > 0);
      default:
        return false;
    }
  }

  const completedStepsCount = $derived(COACH_STEPS.filter((s) => isStepDone(s.id)).length);
  const progressPct = $derived(Math.round((completedStepsCount / COACH_STEPS.length) * 100));

  const readinessItems = $derived.by(() => {
    const ws = workflowState;
    if (!ws) return [];
    const items: Array<{ ok: boolean; label: string; jumpTab?: CoachStepId }> = [
      {
        ok: Boolean(ws.hasVehicle),
        label: lang === 'bg' ? 'Автомобил (марка/модел)' : 'Vehicle (make/model)',
        jumpTab: 'editor',
      },
      {
        ok: Boolean(ws.hasVin || ws.hasRego),
        label: lang === 'bg' ? 'VIN или Rego номер' : 'VIN or Rego number',
        jumpTab: 'editor',
      },
      {
        ok: Boolean((ws.partsCount || 0) > 0),
        label:
          lang === 'bg'
            ? `Части (${ws.partsCount || 0})`
            : `Parts (${ws.partsCount || 0})`,
        jumpTab: 'parts',
      },
      {
        ok: Boolean((ws.labourCount || 0) > 0),
        label:
          lang === 'bg'
            ? `Труд / боя (${ws.labourCount || 0})`
            : `Labour / paint (${ws.labourCount || 0})`,
        jumpTab: 'editor',
      },
      {
        ok: Boolean((ws.photosCount || 0) > 0),
        label:
          lang === 'bg'
            ? `Снимки (${ws.photosCount || 0})`
            : `Photos (${ws.photosCount || 0})`,
        jumpTab: 'photos',
      },
      {
        ok: Boolean(ws.hasWorkshopAbn),
        label: lang === 'bg' ? 'ABN на сервиза (за ATO фактура)' : 'Workshop ABN (for Tax Invoice)',
      },
    ];
    return items;
  });

  const starterChips = $derived(
    context === 'app'
      ? lang === 'bg'
        ? [
            'Какво да направя на тази стъпка?',
            'Готова ли е оценката за PDF?',
            'Как работи Capricorn PDF одитът?',
            'Лична ли е AI паметта ми?',
          ]
        : [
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
    mode = 'ask';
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
        lang: context === 'app' ? lang : 'en',
        workflowState: context === 'app' ? workflowState : undefined,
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

  function goToStep(stepId: string) {
    if (onNavigateTab) onNavigateTab(stepId);
  }

  function goPrevStep() {
    if (currentStepIdx > 0 && onNavigateTab) {
      onNavigateTab(COACH_STEPS[currentStepIdx - 1].id);
    }
  }

  function goNextStep() {
    if (currentStepIdx < COACH_STEPS.length - 1 && onNavigateTab) {
      onNavigateTab(COACH_STEPS[currentStepIdx + 1].id);
    }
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
            <span class="aq-guide__tag">
              {context === 'app' ? `${tier || 'USER'} · ${currentStep.num}/6` : 'GROUNDED AU AI'}
            </span>
          </div>
          <div class="aq-guide__sub">
            {context === 'app'
              ? lang === 'bg'
                ? 'Стъпка по стъпка до финалния PDF документ'
                : 'Step-by-step coach from start to final PDF'
              : 'Strictly scoped to AutoQuote AU · Zero hallucination'}
          </div>
        </div>
        <div class="aq-guide__head-tools">
          {#if context === 'app'}
            <div class="aq-guide__lang" role="group" aria-label="Guide language">
              <button
                type="button"
                class:is-active={lang === 'en'}
                onclick={() => setLang('en')}
              >
                EN
              </button>
              <button
                type="button"
                class:is-active={lang === 'bg'}
                onclick={() => setLang('bg')}
              >
                BG
              </button>
            </div>
          {/if}
          <button
            type="button"
            class="aq-guide__close"
            aria-label="Close AQ Guide"
            onclick={() => (open = false)}
          >
            ✕
          </button>
        </div>
      </header>

      {#if context === 'app'}
        <div class="aq-guide__mode-tabs" role="tablist" aria-label="Assistant mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'coach'}
            class:is-active={mode === 'coach'}
            onclick={() => (mode = 'coach')}
          >
            {lang === 'bg' ? `Водач (${completedStepsCount}/6)` : `Step Coach (${completedStepsCount}/6)`}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'ask'}
            class:is-active={mode === 'ask'}
            onclick={() => (mode = 'ask')}
          >
            {lang === 'bg' ? 'Питай AI' : 'Ask AI'}
          </button>
        </div>
      {/if}

      {#if context === 'app' && mode === 'coach'}
        <div class="aq-guide__body aq-guide__coach">
          <!-- 6-Step Progress Bar -->
          <div class="aq-coach__progress-wrap">
            <div class="aq-coach__progress-bar">
              <div class="aq-coach__progress-fill" style={`width:${progressPct}%`}></div>
            </div>
            <div class="aq-coach__steps">
              {#each COACH_STEPS as step (step.id)}
                <button
                  type="button"
                  class="aq-coach__step-pill"
                  class:is-current={activeTab === step.id}
                  class:is-done={isStepDone(step.id)}
                  title={lang === 'bg' ? step.titleBg : step.titleEn}
                  onclick={() => goToStep(step.id)}
                >
                  <span class="aq-coach__step-num">
                    {isStepDone(step.id) ? '✓' : step.num}
                  </span>
                  <span class="aq-coach__step-lbl">
                    {lang === 'bg' ? step.shortBg : step.shortEn}
                  </span>
                </button>
              {/each}
            </div>
          </div>

          <!-- Current Step Card -->
          <div class="aq-coach__card">
            <div class="aq-coach__card-kicker">
              {lang === 'bg' ? `СТЪПКА ${currentStep.num} ОТ 6` : `STEP ${currentStep.num} OF 6`}
              {#if workflowState?.grandTotalFormatted}
                <span class="aq-coach__total">{workflowState.grandTotalFormatted}</span>
              {/if}
            </div>
            <h4 class="aq-coach__title">
              {lang === 'bg' ? currentStep.titleBg : currentStep.titleEn}
            </h4>
            <p class="aq-coach__goal">
              {lang === 'bg' ? currentStep.goalBg : currentStep.goalEn}
            </p>
            <ul class="aq-coach__tips">
              {#each lang === 'bg' ? currentStep.tipsBg : currentStep.tipsEn as tip}
                <li>{tip}</li>
              {/each}
            </ul>

            <button
              type="button"
              class="aq-coach__ask-btn"
              onclick={() =>
                void sendQuestion(
                  lang === 'bg' ? currentStep.askPromptBg : currentStep.askPromptEn
                )}
            >
              ✦ {lang === 'bg' ? 'AI обяснение за тази стъпка' : 'Explain this step with AI'}
            </button>
          </div>

          <!-- Live Document Readiness Checklist -->
          {#if readinessItems.length > 0}
            <div class="aq-coach__checklist">
              <div class="aq-coach__checklist-title">
                {lang === 'bg' ? 'Готовност за финален документ' : 'Final Document Readiness'}
              </div>
              <div class="aq-coach__checks">
                {#each readinessItems as item}
                  <button
                    type="button"
                    class="aq-coach__check"
                    class:is-ok={item.ok}
                    onclick={() => goToStep(item.jumpTab || 'integrations')}
                  >
                    <span>{item.ok ? '✓' : '○'}</span>
                    <span>{item.label}</span>
                  </button>
                {/each}
              </div>
            </div>
          {/if}

          <!-- Step Navigation Footer -->
          <div class="aq-coach__nav">
            <button
              type="button"
              class="aq-coach__nav-btn"
              disabled={currentStepIdx === 0}
              onclick={goPrevStep}
            >
              ← {lang === 'bg' ? 'Назад' : 'Prev'}
            </button>
            {#if currentStepIdx < COACH_STEPS.length - 1}
              <button
                type="button"
                class="aq-coach__nav-btn aq-coach__nav-btn--primary"
                onclick={goNextStep}
              >
                {lang === 'bg'
                  ? `Към Стъпка ${currentStepIdx + 2} (${COACH_STEPS[currentStepIdx + 1].shortBg})`
                  : `Next: Step ${currentStepIdx + 2} (${COACH_STEPS[currentStepIdx + 1].shortEn})`} →
              </button>
            {:else}
              <button
                type="button"
                class="aq-coach__nav-btn aq-coach__nav-btn--primary"
                onclick={() => goToStep('print')}
              >
                {lang === 'bg' ? 'Към финален PDF' : 'Open Final PDF'} →
              </button>
            {/if}
          </div>
        </div>
      {:else}
        <div class="aq-guide__body">
          {#if messages.length === 0}
            <div class="aq-guide__msg aq-guide__msg--assistant">
              <p>
                {#if context === 'app' && lang === 'bg'}
                  Здравей! Аз съм <strong>AQ Guide</strong> — помагам ти стъпка по стъпка в AutoQuote AU от въвеждането на автомобила до финалния A4 PDF, данъчна фактура и Xero CSV.
                {:else}
                  G'day! I'm <strong>AQ Guide</strong> — trained strictly on AutoQuote AU's real workflow, pricing, Capricorn PDF auditing, OEM parts lookup, and privacy rules.
                {/if}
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
                <p class="aq-guide__typing">
                  {lang === 'bg' ? 'Проверявам текущата оценка…' : 'Checking AutoQuote AU guide…'}
                </p>
              </div>
            {/if}
          {/if}
        </div>
      {/if}

      <form class="aq-guide__form" onsubmit={handleSubmit}>
        <input
          class="aq-guide__input"
          type="text"
          maxlength="400"
          bind:value={input}
          placeholder={context === 'app' && lang === 'bg'
            ? 'Попитай за стъпка, PDF, части, фактура…'
            : 'Ask about a step, Capricorn PDF, parts, pricing…'}
          aria-label="Ask AQ Guide"
        />
        <button type="submit" class="aq-guide__send" disabled={busy || !input.trim()}>
          {context === 'app' && lang === 'bg' ? 'Изпрати' : 'Send'}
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
    <span>
      {open
        ? context === 'app' && lang === 'bg'
          ? 'Скрий водача'
          : 'Hide Guide'
        : context === 'app'
          ? lang === 'bg'
            ? `Водач (${currentStep.num}/6)`
            : `AQ Guide (${currentStep.num}/6)`
          : 'AQ Guide'}
    </span>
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
      width: min(390px, calc(100vw - 24px));
      max-height: min(600px, calc(100vh - 96px));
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

    &__head-tools {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    &__lang {
      display: inline-flex;
      border-radius: 6px;
      overflow: hidden;
      border: 1px solid #cbd5e1;

      button {
        background: transparent;
        border: none;
        font-size: 0.65rem;
        font-weight: 700;
        padding: 3px 6px;
        cursor: pointer;
        color: #64748b;

        &.is-active {
          background: #0f172a;
          color: #ffffff;
        }
      }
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

    &__mode-tabs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      padding: 0 12px 8px;
      gap: 6px;
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;

      button {
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #475569;
        border-radius: 7px;
        padding: 6px 8px;
        font-size: 0.74rem;
        font-weight: 700;
        cursor: pointer;

        &.is-active {
          background: #0f172a;
          border-color: #0f172a;
          color: #ffffff;
        }
      }
    }

    &__body {
      flex: 1;
      overflow-y: auto;
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .aq-coach {
      &__progress-wrap {
        display: flex;
        flex-direction: column;
        gap: 7px;
      }

      &__progress-bar {
        width: 100%;
        height: 5px;
        border-radius: 999px;
        background: #e2e8f0;
        overflow: hidden;
      }

      &__progress-fill {
        height: 100%;
        background: linear-gradient(90deg, #0284c7, #10b981);
        transition: width 0.25s ease;
      }

      &__steps {
        display: grid;
        grid-template-columns: repeat(6, 1fr);
        gap: 4px;
      }

      &__step-pill {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        padding: 5px 2px;
        border-radius: 7px;
        border: 1px solid #e2e8f0;
        background: #f8fafc;
        color: #475569;
        cursor: pointer;

        &.is-done {
          background: #ecfdf5;
          border-color: #a7f3d0;
          color: #047857;
        }

        &.is-current {
          background: #0f172a;
          border-color: #0f172a;
          color: #ffffff;
        }
      }

      &__step-num {
        font-size: 0.72rem;
        font-weight: 800;
        line-height: 1;
      }

      &__step-lbl {
        font-size: 0.6rem;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 100%;
      }

      &__card {
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        border-radius: 10px;
        padding: 11px 12px;
        display: flex;
        flex-direction: column;
        gap: 7px;
      }

      &__card-kicker {
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-family: 'JetBrains Mono', ui-monospace, monospace;
        font-size: 0.62rem;
        font-weight: 700;
        letter-spacing: 0.06em;
        color: #0284c7;
      }

      &__total {
        color: #047857;
        background: #ecfdf5;
        border: 1px solid #a7f3d0;
        padding: 1px 6px;
        border-radius: 4px;
      }

      &__title {
        margin: 0;
        font-size: 0.88rem;
        font-weight: 800;
        color: #0f172a;
      }

      &__goal {
        margin: 0;
        font-size: 0.76rem;
        line-height: 1.45;
        color: #334155;
      }

      &__tips {
        margin: 2px 0 0;
        padding-left: 16px;
        display: flex;
        flex-direction: column;
        gap: 4px;
        font-size: 0.73rem;
        line-height: 1.4;
        color: #475569;
      }

      &__ask-btn {
        margin-top: 2px;
        border: 1px solid #0284c7;
        background: #e0f2fe;
        color: #0369a1;
        border-radius: 7px;
        padding: 6px 10px;
        font-size: 0.74rem;
        font-weight: 700;
        cursor: pointer;

        &:hover {
          background: #bae6fd;
        }
      }

      &__checklist {
        border: 1px solid #e2e8f0;
        border-radius: 10px;
        padding: 9px 10px;
        background: #ffffff;
      }

      &__checklist-title {
        font-size: 0.68rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: #64748b;
        margin-bottom: 6px;
      }

      &__checks {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 5px;
      }

      &__check {
        display: flex;
        align-items: center;
        gap: 5px;
        text-align: left;
        border: 1px solid #e2e8f0;
        background: #f8fafc;
        color: #475569;
        border-radius: 6px;
        padding: 4px 7px;
        font-size: 0.68rem;
        font-weight: 600;
        cursor: pointer;

        &.is-ok {
          background: #ecfdf5;
          border-color: #a7f3d0;
          color: #047857;
        }
      }

      &__nav {
        display: flex;
        justify-content: space-between;
        gap: 6px;
      }

      &__nav-btn {
        flex: 1;
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #334155;
        border-radius: 8px;
        padding: 7px 10px;
        font-size: 0.74rem;
        font-weight: 700;
        cursor: pointer;

        &:disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }

        &--primary {
          flex: 2;
          background: #0f172a;
          border-color: #0f172a;
          color: #ffffff;
        }
      }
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
