import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type GestureResponderEvent,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Directions, Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { LinearTransition } from 'react-native-reanimated';
import Svg, { Line } from 'react-native-svg';

import { donutArcs, DonutChart } from '@/components/charts/donut-chart';
import { AccountBar } from '@/components/transactions/account-bar';
import { CategoryIcon } from '@/components/transactions/category-icon';
import { PeriodHeader } from '@/components/transactions/period-header';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import type { Category } from '@/db/schema';
import { DebtsChip } from '@/features/debts/debts-chip';
import { HomeSidePanel } from '@/features/web/home-panel';
import { Kbd } from '@/features/web/kbd';
import { useWebLayout } from '@/features/web/web-frames';
import { useAccountScope } from '@/features/accounts/hooks';
import { useCategories } from '@/features/categories/hooks';
import {
  useCategoryTotals,
  usePeriodTotals,
  useSelectedPeriod,
} from '@/features/transactions/hooks';
import {
  arcAtAngle,
  arcMidpoints,
  clockAngle,
  connectors,
  orbitGeometry,
  placeIcons,
  pointAt,
  type Point,
} from '@/features/transactions/ring-layout';
import { GroupsCenter, GroupsRing, GROUPS_RING_SPACE } from '@/features/groups/groups-ring';
import { useGroupsSummary } from '@/features/groups/hooks';
import { useSetSetting, useSettings } from '@/features/settings/hooks';
import { useTheme } from '@/hooks/use-theme';
import { deviceLocale } from '@/i18n';
import { formatMoney } from '@/lib/money';
import { useUIStore } from '@/store/ui';
import { AnimationMs, Spacing } from '@/theme';

type CenterMode = 'balance' | 'expense' | 'income' | 'groups';
const NEXT_MODE: Record<CenterMode, CenterMode> = {
  balance: 'expense',
  expense: 'income',
  income: 'balance',
  groups: 'balance',
};
const ICON_SIZE = 44;
const ICON_GAP = Spacing.two;
// Short, linear movement, no bounce
const iconTransition = LinearTransition.duration(AnimationMs);

export default function HomeScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { scope, currency } = useAccountScope();
  const shift = useUIStore((s) => s.shiftPeriod);
  // Wide web: donut on the left, totals, latest transactions and budgets on the right
  const { twoColumns } = useWebLayout();

  const { period, range } = useSelectedPeriod();
  // Groups ring (Settings → Spending groups → Show on Home)
  const settings = useSettings();
  const setSetting = useSetSetting();
  const ringOn = settings.groupsEnabled === true && settings.groupsOnHome === true;
  const { summary: groupsSummary, shares } = useGroupsSummary(period, range, scope);
  // The center starts from the last choice between balance and groups
  const [chosenMode, setChosenMode] = useState<CenterMode>();
  const savedMode: CenterMode = ringOn && settings.homeCenter === 'groups' ? 'groups' : 'balance';
  const current = chosenMode ?? savedMode;
  const mode: CenterMode = current === 'groups' && !ringOn ? 'balance' : current;
  const setMode = (next: CenterMode) => {
    setChosenMode(next);
    if (ringOn && (next === 'groups' || mode === 'groups')) {
      setSetting('homeCenter', next === 'groups' ? 'groups' : 'balance');
    }
  };
  // With the ring the cycle is balance → expenses → income → groups
  const nextMode = (m: CenterMode): CenterMode =>
    ringOn && m === 'income' ? 'groups' : NEXT_MODE[m];
  const chartType = mode === 'income' ? 'income' : 'expense';

  // Around the donut are the categories of the type shown (expenses or income)
  const allCategories = useCategories(chartType, { includeArchived: true });
  // Only active categories around the donut; slices also include archived ones
  const ringCategories = useMemo(() => allCategories.filter((c) => !c.archived), [allCategories]);
  const categoryTotals = useCategoryTotals(range, chartType, scope);
  const totals = usePeriodTotals(range, scope);

  const [area, setArea] = useState({ width: width - Spacing.three * 2, height: 0 });
  const geometry = useMemo(
    () => orbitGeometry({ ...area, iconSize: ICON_SIZE, gap: ICON_GAP }),
    [area],
  );

  // Slices in category order, so the icons keep a stable order
  const segments = useMemo(() => {
    const totalById = new Map(categoryTotals.map((r) => [r.categoryId ?? 'none', r.total]));
    return allCategories
      .filter((c) => totalById.has(c.id))
      .map((c) => ({ key: c.id, value: totalById.get(c.id)!, color: c.color }));
  }, [allCategories, categoryTotals]);
  const arcs = useMemo(() => donutArcs(segments), [segments]);
  const spent = useMemo(() => new Set(segments.map((s) => s.key)), [segments]);

  // Each icon with a slice is placed over the center of its own slice
  const iconPositions = useMemo(() => {
    const minSep = (ICON_SIZE + Spacing.one) / (2 * Math.PI * Math.max(geometry.orbitRadius, 1));
    const angles = placeIcons(
      ringCategories.map((c) => c.id),
      arcMidpoints(arcs),
      minSep,
    );
    return new Map<string, Point>(
      [...angles].map(([id, angle]) => [id, pointAt(geometry.center, geometry.orbitRadius, angle)]),
    );
  }, [ringCategories, arcs, geometry]);

  const lines = connectors(
    arcs,
    iconPositions,
    geometry.center,
    geometry.donutSize / 2,
    ICON_SIZE / 2 + Spacing.half,
  );

  // With the groups ring the donut shrinks to leave room for it
  const donutSize = ringOn ? geometry.donutSize - GROUPS_RING_SPACE * 2 : geometry.donutSize;
  const donutThickness = Math.max(14, donutSize * 0.075);
  const setOpenCategory = useUIStore((s) => s.setOpenCategory);

  // Tap on the ring = list opened on that category; tap in the center = switch view.
  // Absolute coordinates (pageX/Y) compared with the chart position:
  // locationX/Y are relative to the touched element (e.g. the text in the center).
  const donutRef = useRef<ComponentRef<typeof View>>(null);
  const onDonutPress = (e: GestureResponderEvent) => {
    const { pageX, pageY } = e.nativeEvent;
    donutRef.current?.measure((_x, _y, width, height, left, top) => {
      const dx = pageX - (left + width / 2);
      const dy = pageY - (top + height / 2);
      const r = width / 2;
      const onRing = Math.hypot(dx, dy) >= r - donutThickness - Spacing.two;
      const arc = onRing
        ? arcAtAngle(arcs, clockAngle({ x: 0, y: 0 }, { x: dx, y: dy }))
        : undefined;
      if (arc) {
        setOpenCategory(arc.key);
        router.navigate('/transactions');
      } else {
        setMode(nextMode(mode));
      }
    });
  };

  const canShift = period.kind !== 'all';
  // Swipe left/right to move between periods. On the web Fling doesn't fire with
  // touch: a horizontal Pan decides at the end (long or fast enough)
  const swipe =
    Platform.OS === 'web'
      ? Gesture.Pan()
          .runOnJS(true)
          .activeOffsetX([-20, 20])
          .failOffsetY([-25, 25])
          .onEnd((e) => {
            if (!canShift) return;
            if (Math.abs(e.translationX) > 80 || Math.abs(e.velocityX) > 500) {
              shift(e.translationX < 0 ? 1 : -1);
            }
          })
      : Gesture.Race(
          Gesture.Fling()
            .direction(Directions.LEFT)
            .runOnJS(true)
            .onEnd(() => canShift && shift(1)),
          Gesture.Fling()
            .direction(Directions.RIGHT)
            .runOnJS(true)
            .onEnd(() => canShift && shift(-1)),
        );

  const openNew = (type: 'expense' | 'income', category?: Category) =>
    router.push({ pathname: '/transaction/new', params: { type, categoryId: category?.id } });

  const money = (minor: number) => formatMoney(minor, currency, deviceLocale);
  const centerAmount =
    mode === 'balance' ? totals.balance : mode === 'expense' ? totals.expense : totals.income;
  const centerLabel = t(
    mode === 'groups'
      ? 'groups.title'
      : mode === 'balance'
        ? 'home.balance'
        : mode === 'expense'
          ? 'home.expenses'
          : 'home.income',
  );
  const centerA11y =
    mode === 'groups'
      ? `${centerLabel}: ${groupsSummary.groups
          .map((g) => `${t(`groups.${g.group}`)} ${money(g.amount)}`)
          .join(', ')}`
      : `${centerLabel} ${money(centerAmount)}`;

  // On opening, positions change several times in a few moments (measuring the
  // space, totals arriving): icons are put in place without animation,
  // which is enabled only once the layout has settled
  const [animateIcons, setAnimateIcons] = useState(false);
  const measured = area.height > 0;
  useEffect(() => {
    if (animateIcons || !measured) return;
    const timer = setTimeout(() => setAnimateIcons(true), 500);
    return () => clearTimeout(timer);
  }, [animateIcons, measured, iconPositions]);

  const renderIcon = (c: Category) => {
    const p = iconPositions.get(c.id);
    if (!p) return null;
    return (
      <Animated.View
        key={c.id}
        layout={animateIcons ? iconTransition : undefined}
        style={[styles.cell, { left: p.x - ICON_SIZE / 2, top: p.y - ICON_SIZE / 2 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(chartType === 'expense' ? 'home.addTo' : 'home.addIncomeTo', {
            category: c.name,
          })}
          onPress={() => openNew(chartType, c)}
          hitSlop={Spacing.one}
          style={({ pressed }) => pressed && { opacity: 0.6 }}>
          <CategoryIcon
            icon={c.icon}
            color={c.color}
            size={ICON_SIZE}
            filled={spent.has(c.id)}
            group={c.spendingGroup}
          />
        </Pressable>
      </Animated.View>
    );
  };

  const ring = (
    <GestureDetector gesture={swipe}>
      <View
        // Invisible until the real space is known (no initial jumps)
        style={[styles.ring, !measured && styles.hidden]}
        collapsable={false}
        onLayout={(e) => {
          const { width: w, height: h } = e.nativeEvent.layout;
          if (w !== area.width || h !== area.height) setArea({ width: w, height: h });
        }}>
        <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
          {lines.map((l) => (
            <Line
              key={l.key}
              x1={l.from.x}
              y1={l.from.y}
              x2={l.to.x}
              y2={l.to.y}
              stroke={l.color}
              strokeOpacity={0.35}
              strokeWidth={1}
              strokeLinecap="round"
            />
          ))}
        </Svg>

        {ringOn && (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: geometry.center.x - geometry.donutSize / 2,
              top: geometry.center.y - geometry.donutSize / 2,
              width: geometry.donutSize,
              height: geometry.donutSize,
            }}>
            <GroupsRing size={geometry.donutSize} summary={groupsSummary} shares={shares} />
          </View>
        )}

        <Pressable
          ref={donutRef}
          onPress={onDonutPress}
          accessibilityRole="button"
          accessibilityLabel={centerA11y}
          style={{
            position: 'absolute',
            left: geometry.center.x - donutSize / 2,
            top: geometry.center.y - donutSize / 2,
          }}>
          <DonutChart
            segments={segments}
            size={donutSize}
            thickness={donutThickness}
            trackColor={theme.surface}>
            {mode === 'groups' ? (
              <GroupsCenter summary={groupsSummary} />
            ) : (
              <>
                <Text variant="overline" color="textSecondary">
                  {centerLabel}
                </Text>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[
                    styles.centerAmount,
                    {
                      color:
                        mode === 'expense'
                          ? theme.expense
                          : mode === 'income'
                            ? theme.income
                            : theme.text,
                    },
                  ]}>
                  {money(centerAmount)}
                </Text>
                {mode === 'balance' && (
                  <View style={styles.centerTotals}>
                    <Text variant="caption" color="textSecondary" numberOfLines={1}>
                      <Text variant="caption" style={{ color: theme.expense }}>
                        ↓{' '}
                      </Text>
                      {money(totals.expense)}
                    </Text>
                    <Text variant="caption" color="textSecondary" numberOfLines={1}>
                      <Text variant="caption" style={{ color: theme.income }}>
                        ↑{' '}
                      </Text>
                      {money(totals.income)}
                    </Text>
                  </View>
                )}
              </>
            )}
          </DonutChart>
        </Pressable>

        {ringCategories.map(renderIcon)}
      </View>
    </GestureDetector>
  );

  const actions = (
    <View style={styles.actions}>
      <Button
        title={t('home.addExpense')}
        icon={<MaterialCommunityIcons name="minus" size={20} color={theme.expense} />}
        color="expense"
        style={styles.action}
        onPress={() => openNew('expense')}
      />
      <Button
        title={t('home.addIncome')}
        icon={<MaterialCommunityIcons name="plus" size={20} color={theme.income} />}
        color="income"
        style={styles.action}
        onPress={() => openNew('income')}
      />
    </View>
  );

  if (twoColumns) {
    return (
      <Screen>
        <AccountBar>
          <PeriodHeader inline />
        </AccountBar>
        <View style={styles.columns}>
          <View style={styles.ringColumn}>
            {ring}
            {actions}
            <View style={styles.hints}>
              <Kbd>N</Kbd>
              <Text variant="caption" color="textSecondary">
                {t('home.addExpense')}
              </Text>
              <Kbd>E</Kbd>
              <Text variant="caption" color="textSecondary">
                {t('home.addIncome')}
              </Text>
              <Kbd>?</Kbd>
              <Text variant="caption" color="textSecondary">
                {t('web.shortcuts')}
              </Text>
            </View>
          </View>
          <View style={styles.sideColumn}>
            <HomeSidePanel />
          </View>
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.top}>
        <AccountBar />
        <PeriodHeader />
      </View>
      {ring}
      <DebtsChip />
      {actions}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { gap: Spacing.three },
  ring: { flex: 1, marginVertical: Spacing.two },
  hidden: { opacity: 0 },
  cell: { position: 'absolute', width: ICON_SIZE, height: ICON_SIZE },
  centerAmount: { fontSize: 30, lineHeight: 36, fontWeight: '600', letterSpacing: -0.5 },
  centerTotals: { flexDirection: 'row', gap: Spacing.three, marginTop: Spacing.one },
  actions: { flexDirection: 'row', gap: Spacing.three },
  columns: { flex: 1, flexDirection: 'row', gap: Spacing.four, marginTop: Spacing.three },
  ringColumn: { flex: 1.1, maxWidth: 620 },
  sideColumn: { flex: 1, maxWidth: 520 },
  hints: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    marginTop: Spacing.three,
  },
  action: { flex: 1 },
});
