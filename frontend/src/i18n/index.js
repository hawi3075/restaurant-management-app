import React, { useSyncExternalStore } from 'react';
import { Text as NativeText, TextInput as NativeTextInput } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ROWS from './translations';

export const LANGUAGES = [
  { code: 'en', name: 'English', short: 'EN' },
  { code: 'am', name: 'አማርኛ', short: 'አማ' },
  { code: 'om', name: 'Afaan Oromoo', short: 'OM' },
];
const COLUMN = { am: 1, om: 2 };
const STORAGE_KEY = 'language';

const exact = new Map();
const patterns = [];
for (const row of ROWS) {
  if (!row[0].includes('{0}')) {
    exact.set(row[0], row);
    continue;
  }
  const order = [];
  const source = row[0]
    .replace(/[.*+?^$()|[\]\\]/g, '\\$&')
    .replace(/\{(\d)\}/g, (_, index) => { order.push(index); return '(.+?)'; });
  patterns.push({ row, order, regex: new RegExp(`^${source}$`), size: row[0].replace(/\{\d\}/g, '').length });
}
// The most specific sentence is tried first
patterns.sort((a, b) => b.size - a.size);

const lookUp = (text, column) => {
  const known = exact.get(text);
  if (known) return known[column];
  for (const { row, order, regex } of patterns) {
    const match = regex.exec(text);
    if (match) {
      const parts = Object.fromEntries(order.map((key, i) => [key, lookUp(match[i + 1], column)]));
      return row[column].replace(/\{(\d)\}/g, (_, key) => parts[key]);
    }
  }
  return text;
};

// Text without a translation, such as names and dishes, is returned unchanged
export const translate = (text, language = current) => {
  const column = COLUMN[language];
  if (!column || typeof text !== 'string') return text;
  const clean = text.trim().replace(/\s+/g, ' ');
  if (!clean) return text;
  const result = lookUp(clean, column);
  if (result === clean) return text;
  return text.match(/^\s*/)[0] + result + text.match(/\s*$/)[0];
};

let current = 'en';
const listeners = new Set();
const apply = (code) => {
  current = code;
  listeners.forEach((listener) => listener());
};

AsyncStorage.getItem(STORAGE_KEY).then((saved) => {
  if (COLUMN[saved]) apply(saved);
}).catch(() => {});

export const setLanguage = (code) => {
  apply(code);
  AsyncStorage.setItem(STORAGE_KEY, code).catch((error) => console.error('Save language error:', error));
};

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const useLanguage = () => useSyncExternalStore(subscribe, () => current, () => current);

// Joins neighbouring words and numbers, so "Orders (", 3, ")" is one sentence
const translateChildren = (children, language) => {
  const parts = [];
  React.Children.forEach(children, (child) => {
    const isText = typeof child === 'string' || typeof child === 'number';
    if (isText && typeof parts[parts.length - 1] === 'string') parts[parts.length - 1] += child;
    else if (child !== null) parts.push(isText ? String(child) : child);
  });
  const done = parts.map((part) => (typeof part === 'string'
    ? translate(part, language)
    : React.cloneElement(part, { key: part.key ?? `part-${parts.indexOf(part)}` })));
  return done.length === 1 ? done[0] : done;
};

// Use these in place of React Native's Text and TextInput
export function Text({ children, ...props }) {
  const language = useLanguage();
  return <NativeText {...props}>{language === 'en' ? children : translateChildren(children, language)}</NativeText>;
}

export function TextInput({ placeholder, ...props }) {
  const language = useLanguage();
  return <NativeTextInput {...props} placeholder={translate(placeholder, language)} />;
}
