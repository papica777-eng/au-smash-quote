<script lang="ts">
  interface Props {
    variant?: 'lockup' | 'badge';
    compactMobile?: boolean;
    showWordmark?: boolean;
    subtitle?: string;
    size?: number;
    statusDot?: boolean;
  }

  let {
    variant = 'lockup',
    compactMobile = false,
    showWordmark = true,
    subtitle = '',
    size = 26,
    statusDot = false,
  }: Props = $props();
</script>

<span class="aq-brand" class:aq-brand--badge={variant === 'badge'} class:aq-brand--mobile-compact={compactMobile}>
  {#if variant === 'badge'}
    <span class="aq-compact-badge" aria-hidden="true">AQ</span>
    {#if showWordmark}
      <span class="aq-badge-wordmark">
        AutoQuote AU{#if statusDot}<i class="aq-live-dot" aria-hidden="true"></i>{/if}
      </span>
    {/if}
  {:else}
    <svg
      class="aq-lockup-svg"
      width={Math.round(size * 1.38)}
      height={size}
      viewBox="0 0 72 52"
      fill="none"
      aria-hidden="true"
    >
      <path d="M4 46L21.5 6H29.5L47 46H38.2L25.5 15.8L12.8 46H4Z" fill="#FFFFFF" />
      <polygon points="18.5,36 32.5,36 29.3,28.5 21.7,28.5" fill="#F59E0B" />
      <path d="M35.5 15.2C38.6 10.2 44.2 7 50.6 7C60.5 7 68 14.6 68 24.5C68 29.2 66.2 33.4 63.2 36.5L57.4 30.9C59.1 29.2 60.1 27 60.1 24.5C60.1 19.1 55.9 14.8 50.6 14.8C46.3 14.8 42.7 17.5 41.4 21.4L35.5 15.2Z" fill="#FFFFFF" />
      <path d="M43.2 34.4C45.3 36.2 47.8 37.2 50.6 37.2C51.9 37.2 53.1 37 54.2 36.6L59.8 42.2C57.1 43.9 54 44.8 50.6 44.8C45.2 44.8 40.3 42.4 37.1 38.6L43.2 34.4Z" fill="#FFFFFF" />
      <polygon points="48.5,28.5 56.8,28.5 69.5,46 61.2,46" fill="#F59E0B" />
    </svg>

    {#if compactMobile}
      <span class="aq-compact-badge aq-mobile-only" aria-hidden="true">AQ</span>
    {/if}

    {#if showWordmark}
      <span class="aq-brand__copy">
        <span class="aq-brand-text">
          <span class="aq-wordmark">AutoQuote</span>
          <span class="aq-au-pill">AU</span>
          {#if statusDot}
            <i class="aq-live-dot" aria-hidden="true"></i>
          {/if}
        </span>
        {#if subtitle}
          <span class="aq-brand__sub">{subtitle}</span>
        {/if}
      </span>
    {/if}
  {/if}
</span>

<style lang="scss">
  .aq-brand {
    display: inline-flex;
    align-items: center;
    gap: 0.62rem;
    min-width: 0;

    &__copy {
      display: flex;
      flex-direction: column;
      line-height: 1.1;
      min-width: 0;
    }

    &__sub {
      display: none;
      margin-top: 0.2rem;
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.59rem;
      font-weight: 500;
      color: #64748b;
      letter-spacing: 0.06em;
      white-space: nowrap;

      @media (min-width: 768px) {
        display: block;
      }
    }
  }

  .aq-lockup-svg {
    flex-shrink: 0;
    display: block;
  }

  .aq-mobile-only {
    display: none;
  }

  .aq-brand--mobile-compact {
    .aq-mobile-only {
      display: none;
    }

    @media (max-width: 767px) {
      gap: 0.5rem;

      .aq-lockup-svg {
        display: none;
      }

      .aq-mobile-only {
        display: inline-grid;
      }

      .aq-au-pill {
        background: transparent;
        color: #f8fafc;
        padding: 0;
        font-size: 0.94rem;
        font-weight: 700;
        letter-spacing: -0.02em;
        transform: none;
      }

      .aq-wordmark {
        font-size: 0.94rem;
      }
    }
  }

  .aq-brand-text {
    display: inline-flex;
    align-items: flex-start;
    gap: 0.28rem;
    white-space: nowrap;
  }

  .aq-wordmark {
    font-family: 'Inter', 'Space Grotesk', system-ui, sans-serif;
    font-weight: 700;
    font-size: 1.02rem;
    letter-spacing: -0.025em;
    color: #ffffff;
    line-height: 1;
  }

  .aq-au-pill {
    display: inline-block;
    padding: 0.12rem 0.32rem;
    border-radius: 4px;
    background: #f59e0b;
    color: #07090e;
    font-family: 'Inter', system-ui, sans-serif;
    font-size: 0.58rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    line-height: 1;
    transform: translateY(-1px);
  }

  .aq-compact-badge {
    display: inline-grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 6px;
    background: #f59e0b;
    color: #07090e;
    font-family: 'Inter', system-ui, sans-serif;
    font-weight: 800;
    font-size: 0.72rem;
    letter-spacing: -0.03em;
    flex-shrink: 0;
  }

  .aq-badge-wordmark {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-family: 'Inter', system-ui, sans-serif;
    font-weight: 700;
    font-size: 0.92rem;
    letter-spacing: -0.02em;
    color: #f8fafc;
    white-space: nowrap;
  }

  .aq-live-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #10b981;
    box-shadow: 0 0 8px rgba(16, 185, 129, 0.85);
    display: inline-block;
    align-self: center;
    margin-left: 0.18rem;
  }
</style>
