<script lang="ts">
  interface Props {
    size?: number;
    subtitle?: string;
    showWordmark?: boolean;
  }

  let {
    size = 22,
    subtitle = '',
    showWordmark = true,
  }: Props = $props();
</script>

<span class="aq-brand">
  <svg
    class="aq-brand__svg"
    width={Math.round((size * 72) / 52)}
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

  {#if showWordmark}
    <span class="aq-brand__col">
      <span class="aq-brand__name">AutoQuote AU</span>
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
    gap: 10px;
    min-width: 0;

    &__svg {
      flex-shrink: 0;
      display: block;
    }

    &__col {
      display: flex;
      flex-direction: column;
      line-height: 1.15;
      min-width: 0;
    }

    &__name {
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: 14.5px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: #f8fafc;
      white-space: nowrap;
    }

    &__sub {
      display: none;
      margin-top: 2px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 9.5px;
      font-weight: 500;
      letter-spacing: 0.06em;
      color: #64748b;
      white-space: nowrap;

      @media (min-width: 520px) {
        display: block;
      }
    }
  }
</style>
