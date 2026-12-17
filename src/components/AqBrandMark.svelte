<script lang="ts">
  interface Props {
    size?: number;
    showWordmark?: boolean;
    subtitle?: string;
    framed?: boolean;
  }

  let {
    size = 34,
    showWordmark = true,
    subtitle = 'AU-SYD EDGE · 163 MAKES LIVE',
    framed = true,
  }: Props = $props();
</script>

<span class="aq-brand">
  <svg
    class="aq-brand__svg"
    viewBox="0 0 64 48"
    width={Math.round(size * 1.32)}
    height={size}
    fill="none"
    aria-hidden="true"
  >
    {#if framed}
      <!-- Swiss Viewfinder Frame -->
      <path d="M5 13V6.5C5 5.4 5.9 4.5 7 4.5H13.5" stroke="#64748B" stroke-width="1.8" stroke-linecap="square" />
      <path d="M50.5 4.5H57C58.1 4.5 59 5.4 59 6.5V13" stroke="#64748B" stroke-width="1.8" stroke-linecap="square" />
      <path d="M5 35V41.5C5 42.6 5.9 43.5 7 43.5H13.5" stroke="#64748B" stroke-width="1.8" stroke-linecap="square" />
      <path d="M50.5 43.5H57C58.1 43.5 59 42.6 59 41.5V35" stroke="#64748B" stroke-width="1.8" stroke-linecap="square" />
      <!-- Signal Amber Micro Reticles -->
      <path d="M32 1.5V5.5M32 42.5V46.5M1.5 24H5.5M58.5 24H62.5" stroke="#F59E0B" stroke-width="1.6" stroke-linecap="square" />
    {/if}
    <!-- Interlocking Geometric AQ Monogram -->
    <path
      d="M11.5 37L22.2 11H28L34.7 28.4C36.3 32 39.4 33.4 42.4 32.4C45.5 31.4 47.4 28.4 47.4 24.5C47.4 19.2 43.6 15.6 38.7 15.6C35.2 15.6 32.6 17.4 31.1 20L28.3 15C30.9 11.9 34.6 10.2 39 10.2C47.3 10.2 53 16.3 53 24.5C53 32.8 47.3 38.5 39.4 38.5C34.4 38.5 30.5 36.2 28.3 31.8L25 18.8L17.6 37H11.5Z"
      fill="#FFFFFF"
    />
    <!-- Signal Amber A Crossbar -->
    <path d="M19.8 28.5H26.4L27.7 32.8H18.4L19.8 28.5Z" fill="#F59E0B" />
    <!-- Signal Amber Q Tail -->
    <path d="M39.8 29.8H45.5L51.5 38.6H45.4L39.8 29.8Z" fill="#F59E0B" />
  </svg>

  {#if showWordmark}
    <span class="aq-brand__copy">
      <span class="aq-brand__title">
        <strong>AutoQuote</strong>
        <span class="aq-brand__au">AU</span>
      </span>
      {#if subtitle}
        <span class="aq-brand__sub">{subtitle}</span>
      {/if}
    </span>
  {/if}
</span>

<style lang="scss">
  .aq-brand {
    display: inline-flex;
    align-items: center;
    gap: 0.62rem;
    min-width: 0;

    &__svg {
      flex-shrink: 0;
      display: block;
    }

    &__copy {
      display: flex;
      flex-direction: column;
      line-height: 1.12;
      min-width: 0;
    }

    &__title {
      display: inline-flex;
      align-items: center;
      gap: 0.36rem;
      white-space: nowrap;

      strong {
        font-family: 'Space Grotesk', 'Inter', sans-serif;
        font-size: 1.02rem;
        font-weight: 700;
        letter-spacing: -0.025em;
        color: #ffffff;
      }
    }

    &__au {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0.12rem 0.36rem;
      border-radius: 4px;
      background: #f59e0b;
      color: #07090e;
      font-family: 'Space Grotesk', 'Inter', sans-serif;
      font-size: 0.64rem;
      font-weight: 800;
      letter-spacing: 0.04em;
      line-height: 1.1;
    }

    &__sub {
      display: none;
      margin-top: 0.14rem;
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.61rem;
      color: #64748b;
      letter-spacing: 0.05em;
      white-space: nowrap;

      @media (min-width: 520px) {
        display: block;
      }
    }
  }
</style>
