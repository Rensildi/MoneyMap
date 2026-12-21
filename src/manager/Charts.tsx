import { useId, useState } from "react";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  ResponsiveContainer,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import {
  ArrowUpRight,
  ArrowDownLeft,
  ArrowUp,
  ArrowDown,
  Wallet,
  ChevronDown,
  Pencil,
} from "lucide-react";
import { useManager } from "./context";
import { type report } from "./ledger";
import { Empty, Meter } from "./common";
type Report = ReturnType<typeof report>;
const green = "#079574",
  orange = "#f18c51";
function Spark({ data, field }: { data: Report; field: "income" | "expense" }) {
  const color = field === "income" ? green : orange;
  const id = useId();
  return (
    <div className="spark" aria-hidden="true">
      <ResponsiveContainer
        width="100%"
        height="100%"
        minWidth={1}
        initialDimension={{ width: 120, height: 56 }}
      >
        <AreaChart
          data={data.points}
          margin={{ top: 4, right: 1, bottom: 3, left: 1 }}
          accessibilityLayer={false}
        >
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity=".24" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey={field}
            isAnimationActive={false}
            dot={false}
            stroke={color}
            strokeWidth={2}
            fill={"url(#" + id + ")"}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
export function Metrics({ data }: { data: Report }) {
  const { money, range, history, today } = useManager();
  return (
    <div className="metrics">
      <section className="panel metric balance">
        <svg
          aria-hidden="true"
          className="contours"
          viewBox="0 0 400 160"
          preserveAspectRatio="none"
        >
          {Array.from({ length: 34 }, (_, i) => (
            <path
              key={i}
              stroke="currentColor"
              strokeWidth=".9"
              fill="none"
              d={
                "M " +
                (112 + i * 6) +
                " 190 Q " +
                (120 + i * 7) +
                " " +
                (123 - i * 1.2) +
                " " +
                (212 + i * 6) +
                " " +
                (107 - i * 1.5) +
                " T " +
                (300 + i * 4) +
                " " +
                (-30 + i * 1.3)
              }
            />
          ))}
        </svg>
        <h2>
          <span>
            <Wallet size={18} />
          </span>
          {range.end < today ? "Closing balance" : "Total balance"}
        </h2>
        <b>{money(data.closing)}</b>
        <div className="comparison">
          {data.net !== 0 &&
            (data.net < 0 ? <ArrowDown size={14} /> : <ArrowUp size={14} />)}
          <strong>
            {data.net > 0 ? "+" : ""}
            {money(data.net)}
          </strong>{" "}
          net this {range.period}
        </div>
      </section>
      {(["income", "expense"] as const).map((field) => {
        const inc = field === "income",
          prior = data.previous[field],
          change = data[field] - prior;
        const percent = prior ? Math.abs((change / prior) * 100) : 0;
        const good = inc ? change > 0 : change < 0;
        const Icon = inc ? ArrowDownLeft : ArrowUpRight;
        return (
          <button
            type="button"
            className={"panel metric " + field}
            key={field}
            onClick={() => history({ type: field, period: true })}
          >
            <h2>
              <span>
                <Icon size={19} strokeWidth={2.3} />
              </span>
              {inc ? "Income" : "Expenses"}
            </h2>
            <b className={money(data[field]).length > 11 ? "long-value" : ""}>
              {money(data[field])}
            </b>
            <div className="comparison">
              {prior > 0 ? (
                <>
                  <strong
                    className={
                      change === 0 ? "" : good ? "positive" : "negative"
                    }
                  >
                    {change !== 0 &&
                      (change > 0 ? (
                        <ArrowUp size={14} />
                      ) : (
                        <ArrowDown size={14} />
                      ))}
                    {percent.toFixed(1)}%
                  </strong>{" "}
                  vs last {range.period}
                </>
              ) : (
                <>
                  Last {range.period} {money(prior)}
                </>
              )}
            </div>
            <Spark data={data} field={field} />
          </button>
        );
      })}
    </div>
  );
}
export function Trend({ data }: { data: Report }) {
  const { money, book } = useManager();
  const [mode, setMode] = useState("balance");
  const balance = mode === "balance";
  const id = useId();

  const values = data.points.map((p) => p.balance);
  const min = values.reduce((a, b) => Math.min(a, b)),
    max = values.reduce((a, b) => Math.max(a, b));
  const pad =
    max === min ? Math.max(100, Math.abs(min) * 0.03) : (max - min) * 0.1;
  const precise =
    balance && max - min < Math.max(Math.abs(min), Math.abs(max)) * 0.06;
  const mini = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: book.currency,
    notation: precise ? "standard" : "compact",
    maximumFractionDigits: precise ? (max - min < 1000 ? 2 : 0) : 1,
  });
  const items = data.points;
  const axis = (
    <>
      <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="#e5eae9" />
      <XAxis
        dataKey="label"
        axisLine={false}
        tickLine={false}
        tickMargin={12}
        minTickGap={17}
        tick={{ fontSize: 12, fill: "#697876" }}
        interval="preserveStartEnd"
      />
      <YAxis
        width={precise ? 86 : 62}
        tickFormatter={(c) => mini.format(c / 100)}
        tick={{ fontSize: 12, fill: "#697876" }}
        axisLine={false}
        tickLine={false}
        tickMargin={10}
        tickCount={5}
        domain={
          balance ? [Math.floor(min - pad), Math.ceil(max + pad)] : [0, "auto"]
        }
      />
      <Tooltip
        isAnimationActive={false}
        cursor={
          balance
            ? { stroke: "#55bba5", strokeDasharray: "4 3" }
            : { fill: "#f4f8f7" }
        }
        content={({ active, payload }) =>
          active && payload?.length ? (
            <div className="tip">
              <small>{payload[0].payload.date}</small>
              {payload.map((v) => (
                <strong key={String(v.dataKey)}>
                  {v.name} {money(Number(v.value))}
                </strong>
              ))}
            </div>
          ) : null
        }
      />
    </>
  );
  return (
    <section className="panel trend">
      <div className="spread panel-header">
        <h2>{balance ? "Balance over time" : "Cash flow"}</h2>
        <label className="chart-select">
          <select
            aria-label="Chart type"
            value={mode}
            onChange={(e) => setMode(e.target.value)}
          >
            <option value="balance">Balance</option>
            <option value="flow">Cash flow</option>
          </select>
          <ChevronDown size={14} />
        </label>
      </div>
      {data.rows.length ? (
        <div
          className="plot"
          aria-label={balance ? "Balance history" : "Income and expenses"}
        >
          {!balance && (
            <span className="legend">
              <i style={{ background: green }} /> Income{" "}
              <i style={{ background: orange }} /> Expenses
            </span>
          )}
          <ResponsiveContainer
            width="100%"
            height="100%"
            minWidth={1}
            initialDimension={{ width: 120, height: 56 }}
          >
            {balance ? (
              <AreaChart
                data={items}
                margin={{ top: 12, left: -4, right: 17, bottom: 8 }}
              >
                <defs>
                  <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#04a681" stopOpacity=".25" />
                    <stop
                      offset="100%"
                      stopColor="#04a681"
                      stopOpacity=".015"
                    />
                  </linearGradient>
                </defs>
                {axis}
                <Area
                  dataKey="balance"
                  name="Balance"
                  type="monotone"
                  stroke={green}
                  strokeWidth={2.8}
                  fill={"url(#" + id + ")"}
                  baseValue="dataMin"
                  isAnimationActive={false}
                  activeDot={{ r: 5, strokeWidth: 2 }}
                  dot={({ index, cx, cy }) =>
                    index === items.length - 1 ? (
                      <circle
                        key={index}
                        cx={cx}
                        cy={cy}
                        r={5.5}
                        fill={green}
                        stroke="white"
                        strokeWidth={2}
                      />
                    ) : (
                      <g key={index} />
                    )
                  }
                />
              </AreaChart>
            ) : (
              <BarChart
                data={items}
                margin={{ top: 26, left: -4, right: 12, bottom: 8 }}
              >
                {axis}
                <Bar
                  name="Income"
                  dataKey="income"
                  fill={green}
                  isAnimationActive={false}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={32}
                />
                <Bar
                  name="Expenses"
                  dataKey="expense"
                  fill={orange}
                  isAnimationActive={false}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={32}
                />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      ) : (
        <Empty
          title="No activity in this period"
          caption="Add a transaction or choose another date."
        />
      )}
    </section>
  );
}
const colors = [
  "#087f67",
  "#69c9a8",
  "#ffb05f",
  "#8681dc",
  "#65a9da",
  "#c6d2d0",
];
export function Breakdown({ data }: { data: Report }) {
  const { money, book, range, history, open } = useManager();
  const [focus, setFocus] = useState(-1);
  const sums = new Map<string, number>();
  data.rows.forEach((t) => {
    if (t.type === "expense") {
      const key = t.categoryId || "none";
      sums.set(key, (sums.get(key) || 0) + t.amountCents);
    }
  });
  const groups = [...sums]
    .sort((a, b) => b[1] - a[1])
    .map(([id, value]) => ({
      id,
      value,
      label: book.categories.find((c) => c.id === id)?.name ?? "Uncategorized",
    }));
  const list =
    groups.length > 6
      ? [
          ...groups.slice(0, 5),
          {
            id: "rest",
            label: "Other",
            value: groups.slice(5).reduce((s, c) => s + c.value, 0),
          },
        ]
      : groups;
  const active = list[focus];
  const budget = book.monthlyBudget;
  const left = (budget || 0) - data.expense;
  function drill(i: number) {
    history({
      type: "expense",
      period: true,
      category:
        list[i].id === "rest"
          ? groups
              .slice(5)
              .map((g) => g.id)
              .join(",")
          : list[i].id,
    });
  }
  return (
    <section className="panel spending">
      <div className="spread panel-header">
        <h2>Spending by category</h2>
      </div>
      {data.expense ? (
        <div className="breakdown">
          <div className="donut">
            <svg viewBox="0 0 120 120" aria-label="Expenses by category">
              {list.map((group, i) => {
                const share = (group.value / data.expense) * 100,
                  offset =
                    (list.slice(0, i).reduce((s, c) => s + c.value, 0) /
                      data.expense) *
                    100;
                const gap = list.length > 1 ? Math.min(0.6, share * 0.15) : 0;
                return (
                  <circle
                    key={group.id}
                    pathLength="100"
                    cx="60"
                    cy="60"
                    r="50"
                    transform="rotate(-90 60 60)"
                    stroke={colors[i]}
                    strokeWidth={focus === i ? 17 : 14}
                    strokeDasharray={share - gap + " " + (100 - share + gap)}
                    strokeDashoffset={-offset - gap / 2}
                    fill="none"
                    style={{ opacity: active && focus !== i ? 0.55 : 1 }}
                    onMouseEnter={() => setFocus(i)}
                    onMouseLeave={() => setFocus(-1)}
                    onClick={() => drill(i)}
                  />
                );
              })}
            </svg>
            <div>
              <small>{active ? active.label : "Total spent"}</small>
              <strong>
                {active
                  ? ((active.value / data.expense) * 100).toFixed(1) + "%"
                  : money(data.expense)}
              </strong>
            </div>
          </div>
          <div className="category-list">
            {list.map((g, i) => (
              <button
                key={g.id}
                onClick={() => drill(i)}
                onFocus={() => setFocus(i)}
                onBlur={() => setFocus(-1)}
                onMouseEnter={() => setFocus(i)}
                onMouseLeave={() => setFocus(-1)}
              >
                <i style={{ background: colors[i] }} />
                <span>{g.label}</span>
                <strong>{money(g.value)}</strong>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <Empty
          title="No expenses yet"
          caption="Your spending will appear here."
        />
      )}
      {range.period === "month" && (
        <button
          className="budget-foot"
          onClick={() => open({ name: "settings" })}
        >
          <span className="spread">
            <span>
              {budget
                ? "Monthly budget · " + money(budget)
                : "Set a monthly budget"}{" "}
              <Pencil size={13} />
            </span>
            {budget && (
              <strong className={left < 0 ? "negative" : ""}>
                {money(Math.abs(left))} {left < 0 ? "over" : "left"}
              </strong>
            )}
          </span>
          {budget && <Meter used={data.expense} limit={budget} />}
        </button>
      )}
    </section>
  );
}
