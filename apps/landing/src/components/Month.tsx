import { useTranslations } from 'next-intl';
import { MONTH_IDS, MONTH_SCREENS } from './Screens';
import { MonthShow, type Beat } from './MonthShow';

/** Server wrapper: reads the six beats from messages and renders the interactive show. */
export function Month() {
  const t = useTranslations();
  const beats: Beat[] = MONTH_IDS.map((id, i) => {
    const k = `b${i + 1}`;
    return { id, date: t(`${k}.d`), title: t(`${k}.h`), text: t(`${k}.p`), promise: t(`${k}.q`) };
  });
  const screens = MONTH_SCREENS.map((S, i) => <S key={i} />);
  return <MonthShow beats={beats} screens={screens} phoneLabel={t('mo.phoneAria')} />;
}
