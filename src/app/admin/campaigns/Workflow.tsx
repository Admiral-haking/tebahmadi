"use client";
import { useState, useRef } from "react";
import WorkflowInspector from "./WorkflowInspector";
import WorkflowSimulation from "./WorkflowSimulation";
import WorkflowBlocks from "./WorkflowBlocks";
import WorkflowTransitionsEditor from "./WorkflowTransitionsEditor";
import { copyGroupTransitions, setDefaultTransition, transitionErrors } from "@/campaigns/workflow-transitions";
import { newRule } from "@/campaigns/templates";
import { duplicateWorkflowGroup, duplicateWorkflowRule, toggleRuleConnection, type RuleEdge } from "@/campaigns/workflow-connections";
import {
  actions,
  policies,
  type Definition,
  type Rule,
} from "@/campaigns/definition";

type Edge = RuleEdge;
const edgeDragType = "application/x-campaign-edge";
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
  const [editing,setEditing]=useState(true), [selectedRule,selectRule]=useState(""), [selectedGroup,selectGroup]=useState("");
  const [newPolicy,setNewPolicy]=useState<keyof typeof policies | "">("");
  const [flowLink, setFlowLink] = useState(false), [flowSource, setFlowSource] = useState("");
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
  const inspected = nodes.find(node => node.r.id === selectedRule)?.r;
  const group = data.groups.find(item => item.id === selectedGroup);
  function changeGroup(update: (group: Definition["groups"][number]) => void) {
    edit(draft => { const item = draft.groups.find(g => g.id === selectedGroup); if (item) update(item); });
  }
  function freshId() {
    let id: string;
    do { id = "r" + crypto.randomUUID().slice(0, 8); }
    while (data.groups.some(g => g.id === id || g.rules.some(r => r.id === id)));
    return id;
  }
  function changeInspected(update: (rule: Rule) => void) {
    edit(draft => {
      const rule = draft.groups.flatMap(group => group.rules).find(item => item.id === selectedRule);
      if (rule) update(rule);
    });
  }
  function connect(r: Rule, from = source) {
    warn("");
    if (!from) { pick(r.id); return; }
    pick("");
    const result = toggleRuleConnection(data.groups, from, r.id, edge);
    if (!result.rule) {
      warn(result.error === "order" ? "مبدأ باید در گروه قبلی باشد." :
        result.error === "conflict" ? "ابتدا رابطهٔ قبلی را حذف کنید." : "مبدأ و مقصد باید متفاوت باشند.");
      return;
    }
    edit(draft => {
      const target = draft.groups.flatMap(group => group.rules).find(rule => rule.id === r.id);
      if (target) target[edge] = result.rule[edge];
    });
  }
  function connectGroups(from: string, to: string) {
    const updated = setDefaultTransition(data.groups, data.transitions ?? [], from, to);
    setFlowSource("");
    if (!updated) { warn("مسیر باید به گروه بعدی اشاره کند."); return; }
    edit(draft => { draft.transitions = updated; });
    warn("مسیر پیش‌فرض متصل شد.");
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
    if (transitionErrors(groups, data.transitions).length) {
      warn("این جابه‌جایی مسیرهای گردش کار را نامعتبر می‌کند.");
      return;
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
    if (transitionErrors(draft.groups, draft.transitions).length) {
      warn("این جابه‌جایی قانون، شرط مسیر را نامعتبر می‌کند.");
      return;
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
        قانون مبدأ و سپس مقصد را انتخاب کنید یا مبدأ را روی مقصد بکشید.
        انتخاب دوبارهٔ همان رابطه آن را حذف می‌کند. برای اتصال مسیر پیش‌فرض گروه‌ها
        حالت اتصال مسیر را انتخاب کنید.
      </p>
      <nav>
        <button type="button" aria-pressed={editing} onClick={() => { setEditing(true); setFlowLink(false); setFlowSource(""); pick(""); }}>ویرایش گره</button>
        <button type="button" aria-pressed={flowLink} onClick={() => {
          setFlowLink(!flowLink); setFlowSource(""); setEditing(false); pick(""); warn("");
        }}>اتصال مسیر گروه‌ها</button>
        {(Object.keys(labels) as Edge[]).map((k) => (
          <button
            key={k}
            aria-pressed={!editing && !flowLink && k === edge}
            style={{
              background: colors[k],
              outline: !editing && edge === k ? "3px solid #d5af56" : "",
            }}
            onClick={() => { mode(k); setEditing(false); setFlowLink(false); setFlowSource(""); pick(""); }}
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
        <label>سیاست گروه جدید<select value={newPolicy} onChange={event => setNewPolicy(event.target.value as typeof newPolicy)}>
          <option value="">انتخاب سیاست</option>
          {Object.entries(policies).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select></label>
        <button type="button" disabled={!newPolicy || data.groups.length >= 24} onClick={() => {
          if (!newPolicy) return;
          const id = freshId();
          edit(d => { d.groups.push({ id, title: "گروه جدید", policy: newPolicy, limit: 1, lock: false, rules: [] }); });
          selectGroup(id); selectRule(""); setEditing(true); setFlowLink(false); setFlowSource(""); setNewPolicy("");
        }}>افزودن گروه</button>
        <button type="button" disabled={!group || nodes.length >= 64} onClick={() => {
          if (!group) return;
          const id = freshId();
          edit(d => { d.groups.find(g => g.id === group.id)?.rules.push(newRule(id)); });
          selectRule(id); selectGroup(""); setEditing(true); setFlowLink(false); setFlowSource("");
        }}>افزودن قانون به گروه</button>
        <button type="button" disabled={!editing || !selectedRule || nodes.length >= 64} onClick={() => {
          const copy = duplicateWorkflowRule(data.groups, selectedRule, () => "r" + crypto.randomUUID().slice(0, 8));
          if (!copy) return;
          edit(draft => { draft.groups = copy.groups; });
          selectRule(copy.selected); selectGroup(""); warn("");
        }}>تکثیر قانون</button>
        <button type="button" disabled={!editing || !selectedGroup || data.groups.length >= 24} onClick={() => {
          const copy = duplicateWorkflowGroup(data.groups, selectedGroup, () => "r" + crypto.randomUUID().slice(0, 8));
          if (!copy) { warn("سقف تعداد گروه یا قانون پر شده است."); return; }
          const original = data.groups.find(item => item.id === selectedGroup)!;
          const duplicate = copy.groups.find(item => item.id === copy.selected)!;
          const ids = new Map(original.rules.map((rule, index) => [rule.id, duplicate.rules[index].id]));
          const transitions = copyGroupTransitions(data.transitions ?? [], original.id, duplicate.id, ids);
          if (!transitions) { warn("سقف مسیرهای گردش کار پر شده است."); return; }
          edit(draft => { draft.groups = copy.groups; if (draft.transitions) draft.transitions = transitions; });
          selectGroup(copy.selected); selectRule(""); warn("");
        }}>تکثیر گروه</button>
        <button disabled={!(editing ? selectedRule : source)} onClick={()=>{
          const node=nodes.find(n=>n.r.id===(editing ? selectedRule : source));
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
              <defs><marker id="workflow-flow-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                <path d="M0 0 L6 3 L0 6 Z" fill="#3159a5" />
              </marker></defs>
              {(data.transitions ?? []).map((edge, index) => {
                const from = data.groups.findIndex(group => group.id === edge.from);
                const to = edge.to === null ? data.groups.length : data.groups.findIndex(group => group.id === edge.to);
                if (from < 0 || to <= from) return null;
                const x = 24 + 314 * (data.groups.length - from - 1) + 112;
                const target = edge.to === null ? 4 : 24 + 314 * (data.groups.length - to - 1) + 112;
                const rail = 84 + (index % 3) * 3;
                return <path key={index} d={`M ${x} 78 V ${rail} H ${target} V 79`}
                  stroke="#3159a5" strokeWidth="2" fill="none" strokeDasharray={edge.when === "always" ? undefined : "5 3"}
                  markerEnd="url(#workflow-flow-arrow)" />;
              })}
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
                  if (flowLink) {
                    e.dataTransfer.setData("application/x-campaign-flow", g.id);
                    e.dataTransfer.effectAllowed = "link";
                    return;
                  }
                  e.dataTransfer.setData("application/x-group", String(i));
                  e.dataTransfer.effectAllowed="move";
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (flowLink) {
                    const from = e.dataTransfer.getData("application/x-campaign-flow");
                    if (from) connectGroups(from, g.id);
                    return;
                  }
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
                onClick={() => {
                  if (flowLink) {
                    if (flowSource) connectGroups(flowSource, g.id);
                    else { setFlowSource(g.id); warn("گروه مقصد را انتخاب کنید."); }
                  } else if (editing) { selectGroup(g.id); selectRule(""); }
                  else document.getElementById(g.id)?.scrollIntoView();
                }}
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
                aria-pressed={(editing ? selectedRule : source) === r.id}
                draggable
                onDragStart={event=>{
                  if (flowLink) { event.preventDefault(); return; }
                  const node=nodes.find(item=>item.r.id===r.id)!;
                  if (editing) {
                    event.dataTransfer.setData("application/x-rule",node.i+":"+node.j);
                    event.dataTransfer.effectAllowed="move";
                  } else {
                    event.dataTransfer.setData(edgeDragType, r.id);
                    event.dataTransfer.effectAllowed="link";
                  }
                }}
                onDragOver={event => {
                  if (!editing && !flowLink && event.dataTransfer.types.includes(edgeDragType)) {
                    event.preventDefault(); event.dataTransfer.dropEffect = "link";
                  }
                }}
                onDrop={event => {
                  if (editing || flowLink || !event.dataTransfer.types.includes(edgeDragType)) return;
                  event.preventDefault(); event.stopPropagation();
                  connect(r, event.dataTransfer.getData(edgeDragType));
                }}
                onClick={() => { if (flowLink) return; if (editing) { selectRule(r.id); selectGroup(""); } else connect(r); }}
                style={{
                  position: "absolute",
                  left: x,
                  top: y,
                  width: 224,
                  height: 96,
                  overflow: "hidden",
                  background: (editing ? selectedRule : source) === r.id ? "#ffe2a6" : "#fff",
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
      {editing && group && <section dir="rtl" aria-label="ویرایش گروه">
        <h4>ویرایش گروه</h4>
        <label>عنوان<input value={group.title} onChange={event => changeGroup(g => { g.title = event.target.value; })} /></label>
        <label>سیاست انتخاب<select value={group.policy} onChange={event => changeGroup(g => {
          g.policy = event.target.value as typeof g.policy;
          if (g.policy !== "choice") delete g.minSelections;
        })}>
          {Object.entries(policies).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select></label>
        <label>حد انتخاب<input type="number" min="1" max="64" value={group.limit} onChange={event => {
          const value = Number(event.target.value);
          if (Number.isInteger(value) && value >= 1 && value <= 64) changeGroup(g => {
            g.limit = value;
            if (g.minSelections !== undefined && g.minSelections > value) g.minSelections = value;
          });
        }} /></label>
        {group.policy === "choice" && <label>حداقل انتخاب لازم<input type="number" min="0" max={group.limit}
          value={group.minSelections ?? 0} onChange={event => {
            const value = Number(event.target.value);
            if (Number.isInteger(value) && value >= 0 && value <= group.limit)
              changeGroup(g => { if (value) g.minSelections = value; else delete g.minSelections; });
          }} /></label>}
        <label><input type="checkbox" checked={group.lock} onChange={event => changeGroup(g => { g.lock = event.target.checked; })} /> قفل انتخاب</label>
      </section>}
      {editing && inspected && <WorkflowInspector key={inspected.id} rule={inspected} change={changeInspected} />}
      <WorkflowTransitionsEditor data={data} edit={edit} />
      <WorkflowSimulation data={data} edit={edit} />
      <WorkflowBlocks data={data} selected={editing ? inspected : undefined} edit={edit} />
    </section>
  );
}
