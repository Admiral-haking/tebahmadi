"use client";
import { useState, useRef } from "react";
import {
  actions,
  policies,
  type Definition,
  type Rule,
} from "@/campaigns/definition";

type Edge = "requires" | "excludes" | "replaces";
const labels = {
  requires: "نیازمند",
  excludes: "ناسازگار",
  replaces: "جایگزین",
};
const colors = {
  requires: "#136c58",
  excludes: "#ae2642",
  replaces: "#9a5917",
};
export default function Workflow({
  data,
  edit,
}: {
  data: Definition;
  edit: (fn: (draft: Definition) => void) => void;
}) {
  const [zoom, scale] = useState(1),
    [source, pick] = useState(""),
    [edge, mode] = useState<Edge>("requires"),
    [warning, warn] = useState("");
  const [clipboard,copyRule]=useState<Rule>();
  const pan=useRef<{x:number;y:number;left:number;top:number}|null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const nodes = data.groups.flatMap((g, i) =>
    g.rules.map((r, j) => ({
      r,
      g,
      i,
      j,
      x: 24 + 314 * (data.groups.length - i - 1),
      y: 98 + j * 128,
    })),
  );
  const width = Math.max(460, 314 * data.groups.length + 28),
    height = Math.max(
      260,
      130 + 128 * Math.max(0, ...data.groups.map((g) => g.rules.length)),
    );
  function connect(r: Rule) {
    warn("");
    if (!source) {
      pick(r.id);
      return;
    }
    const a = nodes.find((n) => n.r.id === source),
      b = nodes.find((n) => n.r.id === r.id)!;
    pick("");
    if (!a || a.r.id === r.id) return;
    if (edge !== "excludes" && a.i >= b.i) {
      warn("مبدأ باید در گروه قبلی باشد.");
      return;
    }
    if (
      !r[edge].includes(source) &&
      (["requires", "excludes", "replaces"] as Edge[]).some(
        (k) => k !== edge && r[k].includes(source),
      )
    ) {
      warn("ابتدا رابطهٔ قبلی را حذف کنید.");
      return;
    }
    edit((c) => {
      const target = c.groups[b.i].rules[b.j];
      target[edge] = target[edge].includes(source)
        ? target[edge].filter((id) => id !== source)
        : [...target[edge], source];
    });
  }
  function move(from: number, to: number) {
    if (!Number.isInteger(from) || !data.groups[from] || from === to) return;
    const groups = [...data.groups];
    groups.splice(to, 0, ...groups.splice(from, 1));
    const prior = new Set<string>();
    for (const g of groups) {
      if (
        g.rules.some((r) =>
          [...r.requires, ...r.replaces].some((x) => !prior.has(x)),
        )
      ) {
        warn("این جابه‌جایی ترتیب وابستگی‌ها را نقض می‌کند.");
        return;
      }
      g.rules.forEach((r) => prior.add(r.id));
    }
    warn("");
    edit((c) => c.groups.splice(to, 0, ...c.groups.splice(from, 1)));
  }
  function moveRule(fromGroup:number, fromRule:number, toGroup:number) {
    if(fromGroup===toGroup || !data.groups[fromGroup]?.rules[fromRule] || !data.groups[toGroup])return;
    const draft=structuredClone(data);
    const [rule]=draft.groups[fromGroup].rules.splice(fromRule,1);
    draft.groups[toGroup].rules.push(rule);
    const prior=new Set<string>();
    for(const group of draft.groups){
      for(const candidate of group.rules){
        if([...candidate.requires,...candidate.replaces].some(id=>!prior.has(id))){
          warn("جابه‌جایی قانون به رابطهٔ وابستگی آسیب می‌زند.");
          return;
        }
        prior.add(candidate.id);
      }
    }
    warn("");
    edit(current=>{
      const [moved]=current.groups[fromGroup].rules.splice(fromRule,1);
      current.groups[toGroup].rules.push(moved);
    });
  }
  return (
    <section>
      <h3>نقشهٔ اجرا</h3>
      <p>
        عنوان گروه را بکشید تا ترتیب عوض شود. برای ایجاد یا حذف رابطه ابتدا
        قانون مبدأ و سپس مقصد را انتخاب کنید. مقصد به مبدأ وابسته می‌شود.
      </p>
      <nav>
        {(Object.keys(labels) as Edge[]).map((k) => (
          <button
            key={k}
            aria-pressed={k === edge}
            style={{
              background: colors[k],
              outline: edge === k ? "3px solid #d5af56" : "",
            }}
            onClick={() => mode(k)}
          >
            {labels[k]}
          </button>
        ))}
        <button onClick={() => scale(Math.min(1.6, zoom + 0.1))}>
          بزرگ‌نمایی
        </button>
        <button onClick={() => scale(Math.max(0.4, zoom - 0.1))}>
          کوچک‌نمایی
        </button>
        <button
          onClick={() => {
            scale(1);
            pick("");
            warn("");
            viewport.current?.scrollTo(0, 0);
          }}
        >
          بازنشانی نما
        </button>
      </nav>
      <div>
        <button disabled={!source} onClick={()=>{
          const node=nodes.find(n=>n.r.id===source);
          if(node)copyRule(structuredClone(node.r));
          pick("");
        }}>کپی قانون انتخاب‌شده</button>
        {clipboard && <label>درج «{clipboard.title}» بدون روابط قبلی
          <select value="" onChange={event=>{
            if(!event.target.value)return;
            const index=Number(event.target.value);
            const rule=structuredClone(clipboard);
            rule.id="r"+crypto.randomUUID().slice(0,8);
            rule.requires=[];rule.excludes=[];rule.replaces=[];
            edit(draft=>draft.groups[index].rules.push(rule));
            pick("");
          }}>
            <option value="">انتخاب گروه مقصد</option>
            {data.groups.map((group,i)=><option key={group.id} value={i} disabled={group.rules.length>=64}>{group.title}</option>)}
          </select>
        </label>}
      </div>
      <p role="alert">{warning}</p>
      <div
        ref={viewport}
        onPointerDown={event=>{
          if(event.pointerType!=="mouse" || event.button!==0 ||
            (event.target as Element).closest("button,[draggable=true],a,input,select"))return;
          const el=event.currentTarget;
          el.setPointerCapture(event.pointerId);
          pan.current={x:event.clientX,y:event.clientY,left:el.scrollLeft,top:el.scrollTop};
        }}
        onPointerMove={event=>{
          const origin=pan.current;
          if(!origin || !event.currentTarget.hasPointerCapture(event.pointerId))return;
          event.currentTarget.scrollTo(origin.left+origin.x-event.clientX,origin.top+origin.y-event.clientY);
        }}
        onLostPointerCapture={()=>{pan.current=null}}
        tabIndex={0}
        aria-label="نقشه گردش کار"
        style={{
          display: "block",
          overflow: "auto",
          maxHeight: 540,
          background:
            "radial-gradient(#bed3ca 1px, transparent 1px) 0 0/18px 18px",
        }}
      >
        <div
          dir="ltr"
          style={{
            display: "block",
            position: "relative",
            width: width * zoom,
            height: height * zoom,
            margin: 0,
          }}
        >
          <div
            style={{
              position: "absolute",
              display: "block",
              width,
              height,
              transformOrigin: "top left",
              transform: "scale(" + zoom + ")",
              margin: 0,
            }}
          >
            <svg
              width={width}
              height={height}
              style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
              aria-hidden
            >
              {nodes.flatMap((n) =>
                (Object.keys(labels) as Edge[]).flatMap((k) =>
                  n.r[k].map((id) => {
                    const a = nodes.find((x) => x.r.id === id);
                    if (!a) return null;
                    const x = a.x,
                      y = a.y + 48,
                      u = n.x + 224,
                      v = n.y + 48;
                    return (
                      <path
                        key={n.r.id + k + id}
                        d={
                          a.i === n.i
                            ? "M" +
                              x +
                              " " +
                              y +
                              " C" +
                              (x - 30) +
                              " " +
                              y +
                              " " +
                              (x - 30) +
                              " " +
                              v +
                              " " +
                              x +
                              " " +
                              v
                            : "M" +
                              x +
                              " " +
                              y +
                              " C" +
                              (x - 52) +
                              " " +
                              y +
                              " " +
                              (u + 52) +
                              " " +
                              v +
                              " " +
                              u +
                              " " +
                              v
                        }
                        fill="none"
                        stroke={colors[k]}
                        strokeWidth="3"
                        strokeDasharray={k === "excludes" ? "5 4" : undefined}
                      />
                    );
                  }),
                ),
              )}
            </svg>
            {data.groups.map((g, i) => (
              <button
                key={g.id}
                dir="rtl"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("application/x-group", String(i));
                  e.dataTransfer.effectAllowed="move";
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = e.dataTransfer.getData("application/x-group");
                  if(id)move(Number(id),i);
                  const rule=e.dataTransfer.getData("application/x-rule");
                  if(rule){
                    const [fromGroup,fromRule]=rule.split(":").map(Number);
                    moveRule(fromGroup,fromRule,i);
                  }
                }}
                style={{
                  position: "absolute",
                  left: 24 + 314 * (data.groups.length - i - 1),
                  width: 224,
                  top: 8,
                  height: 70,
                  overflow: "hidden",
                }}
                onClick={() => document.getElementById(g.id)?.scrollIntoView()}
              >
                {i + 1} · {g.title}
                <br />
                {policies[g.policy]}
              </button>
            ))}
            {nodes.map(({ r, x, y }) => (
              <button
                key={r.id}
                dir="rtl"
                aria-pressed={source === r.id}
                draggable
                onDragStart={event=>{
                  const node=nodes.find(item=>item.r.id===r.id)!;
                  event.dataTransfer.setData("application/x-rule",node.i+":"+node.j);
                  event.dataTransfer.effectAllowed="move";
                }}
                onClick={() => connect(r)}
                style={{
                  position: "absolute",
                  left: x,
                  top: y,
                  width: 224,
                  height: 96,
                  overflow: "hidden",
                  background: source === r.id ? "#ffe2a6" : "#fff",
                  color: "#173b35",
                  border: "2px solid #397362",
                }}
              >
                {r.title || "قانون بدون عنوان"}
                <br />
                {actions[r.action]} · {r.conditions.length} شرط
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
