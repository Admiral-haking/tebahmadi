"use client";

import { useState } from "react";
import type { Definition } from "@/campaigns/definition";
import { setDefaultTransition, transitionErrors, type WorkflowTransition } from "@/campaigns/workflow-transitions";

export default function WorkflowTransitionsEditor({ data, edit }: {
  data: Definition; edit: (update: (draft: Definition) => void) => void;
}) {
  const [source, setSource] = useState("");
  const edges = data.transitions ?? [];
  const sources = [...new Set(edges.map(edge => edge.from))];
  const available = data.groups.filter(group => !sources.includes(group.id));
  const errors = transitionErrors(data.groups, edges);
  const change = (update: (edges: WorkflowTransition[]) => WorkflowTransition[]) =>
    edit(draft => { draft.transitions = update(draft.transitions ?? []); });
  function addSource() {
    const index = data.groups.findIndex(group => group.id === source);
    if (index < 0) return;
    const updated = setDefaultTransition(data.groups, edges, source, data.groups[index + 1]?.id ?? null);
    if (updated) { edit(draft => { draft.transitions = updated; }); setSource(""); }
  }
  function updateEdge(index: number, update: Partial<WorkflowTransition>) {
    change(current => current.map((edge, i) => i === index ? { ...edge, ...update } : edge));
  }
  function move(index: number, other: number) {
    change(current => {
      const next = [...current];
      [next[index], next[other]] = [next[other], next[index]];
      return next;
    });
  }
  return <section dir="rtl" aria-label="مسیرهای گردش کار">
    <h4>مسیرهای گردش کار</h4>
    <p>اولین شرط برقرار اجرا می‌شود. مسیر پیش‌فرض در پایان است. گروه‌های بدون مسیر به ترتیب اجرا می‌شوند.</p>
    <label>گروه مبدأ<select value={source} onChange={event => setSource(event.target.value)}>
      <option value="">انتخاب گروه</option>
      {available.map(group => <option key={group.id} value={group.id}>{group.title || group.id}</option>)}
    </select></label>
    <button type="button" disabled={!available.some(group => group.id === source) || edges.length >= 128}
      onClick={addSource}>افزودن مسیر گروه</button>
    {sources.map(from => {
      const groupIndex = data.groups.findIndex(group => group.id === from);
      const rules = data.groups.slice(0, groupIndex + 1).flatMap(group => group.rules);
      const targets = data.groups.slice(groupIndex + 1);
      const rows = edges.map((edge, index) => ({ edge, index })).filter(row => row.edge.from === from);
      const fallback = rows.find(row => row.edge.when === "always");
      const conditional = rows.filter(row => row.edge.when !== "always");
      const nextCondition = rules.flatMap(rule => (["selected", "not_selected"] as const)
        .map(when => ({ rule: rule.id, when })))
        .find(candidate => !conditional.some(row => row.edge.rule === candidate.rule && row.edge.when === candidate.when));
      return <fieldset key={from}>
        <legend>{data.groups[groupIndex]?.title || from}</legend>
        {rows.map(({ edge, index }) => {
          const position = conditional.findIndex(row => row.index === index);
          return <div key={index}>
            {edge.when === "always" ? <strong>مسیر پیش‌فرض</strong> : <>
              <label>شرط مسیر<select value={edge.when} onChange={event =>
                updateEdge(index, { when: event.target.value as WorkflowTransition["when"] })}>
                <option value="selected">قانون انتخاب شده</option>
                <option value="not_selected">قانون انتخاب نشده</option>
              </select></label>
              <label>قانون مسیر<select value={edge.rule ?? ""} onChange={event => updateEdge(index, { rule: event.target.value })}>
                <option value="" disabled>انتخاب قانون</option>
                {edge.rule && !rules.some(rule => rule.id === edge.rule) && <option value={edge.rule}>قانون نامعتبر</option>}
                {rules.map(rule => <option key={rule.id} value={rule.id}>{rule.title || rule.id}</option>)}
              </select></label>
            </>}
            <label>مقصد مسیر<select value={edge.to ?? ""} onChange={event => updateEdge(index, { to: event.target.value || null })}>
              <option value="">پایان گردش کار</option>
              {edge.to && !targets.some(group => group.id === edge.to) && <option value={edge.to}>مقصد نامعتبر</option>}
              {targets.map(group => <option key={group.id} value={group.id}>{group.title || group.id}</option>)}
            </select></label>
            {edge.when !== "always" && <>
              <button type="button" disabled={position <= 0} onClick={() => move(index, conditional[position - 1].index)}>بالاتر</button>
              <button type="button" disabled={position >= conditional.length - 1} onClick={() => move(index, conditional[position + 1].index)}>پایین‌تر</button>
              <button type="button" onClick={() => change(current => current.filter((_, i) => i !== index))}>حذف شرط مسیر</button>
            </>}
          </div>;
        })}
        <button type="button" disabled={!fallback || !nextCondition || edges.length >= 128} onClick={() => {
          if (!fallback || !nextCondition) return;
          change(current => {
            const next = [...current];
            next.splice(fallback.index, 0, { from, to: fallback.edge.to, ...nextCondition });
            return next;
          });
        }}>افزودن شرط مسیر</button>
        <button type="button" onClick={() => change(current => current.filter(edge => edge.from !== from))}>
          حذف مسیرهای گروه
        </button>
      </fieldset>;
    })}
    {errors.length > 0 && <ul role="alert">{errors.map((error, index) => <li key={index}>{error}</li>)}</ul>}
  </section>;
}
