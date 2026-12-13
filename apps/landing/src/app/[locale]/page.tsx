import { setRequestLocale } from 'next-intl/server';
import { globeSvg, sealSvg } from '@/art/site';
import { Defs } from '@/components/Bits';
import { Abroad } from '@/components/site/Abroad';
import { Invite } from '@/components/site/Invite';
import { Nav } from '@/components/site/Nav';
import { Pricing } from '@/components/site/Pricing';
import {
  Footer,
  Hero,
  Ledger,
  Plaque,
  Roles,
  Seals,
  Tale,
  Tower,
} from '@/components/site/Sections';
import { SiteFx } from '@/components/site/SiteFx';
import { Year } from '@/components/site/Year';
import { siteCopy } from '@/copy';
import '../site.css';

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const c = await siteCopy(locale);
  return (
    <div className="lx">
      <Defs />
      <Nav c={c.nav} locale={locale} />
      <main>
        <Hero c={c.hero} />
        <Tower c={c.tower} />
        <Ledger c={c.ledger} />
        <Seals c={c.seals} />
        <Year c={c.year} locale={locale} />
        <Roles c={c.roles} />
        <Abroad c={c.abroad} globe={globeSvg(c.abroad.cities, c.abroad.tehran)} />
        <Plaque c={c.plaque} />
        <Pricing c={c.pricing} locale={locale} />
        <Invite c={c.invite} seal={sealSvg(0, c.seals.wax[0]).replaceAll('s0', 'sdone')} />
        <Tale c={c.tale} />
      </main>
      <Footer c={c.foot} />
      <SiteFx locale={locale} />
    </div>
  );
}
