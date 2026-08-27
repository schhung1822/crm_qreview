import { InlineStack, Link } from '@shopify/polaris';

interface LegalLinksProps {
  termsLabel: string;
  privacyLabel: string;
  compact?: boolean;
}

export function LegalLinks({
  termsLabel,
  privacyLabel,
  compact = false,
}: LegalLinksProps) {
  return (
    <footer className={compact ? 'legal-links legal-links--compact' : 'legal-links'}>
      <InlineStack align="center" gap="400" wrap>
        <Link url="/term">{termsLabel}</Link>
        <Link url="/privacy">{privacyLabel}</Link>
      </InlineStack>
    </footer>
  );
}
