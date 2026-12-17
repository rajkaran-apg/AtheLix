import Image from 'next/image';
import Link from 'next/link';
import logoImg from '../../public/athelix-logo.png';

export function BrandMark({ compact = false, href }: { compact?: boolean; href?: string }) {
  const size = compact ? 32 : 36;
  const inner = (
    <>
      <span
        className={compact ? 'brand-mark-box compact' : 'brand-mark-box'}
        style={{ overflow: 'hidden' }}
        aria-hidden="true"
      >
        <Image
          src={logoImg}
          alt=""
          width={size}
          height={size}
          priority
          style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
        />
      </span>
      <span className={compact ? 't-title-md' : 't-headline-md'}>AtheLix</span>
    </>
  );

  if (href) {
    return (
      <Link href={href} className="brand-link">
        {inner}
      </Link>
    );
  }

  return <div className="brand-link">{inner}</div>;
}
