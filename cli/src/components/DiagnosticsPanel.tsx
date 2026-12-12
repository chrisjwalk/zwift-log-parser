import React from 'react';
import { Box, Text } from 'ink';
import type { Diagnosis, TipSeverity } from '@zwift-log-parser/core';
import { Section } from './Section.js';

// Status colors paired with icon + label, never color alone
export const TIP_COLORS: Record<TipSeverity, string> = {
  good: 'green',
  info: 'cyan',
  warning: 'yellow',
  serious: '#f18a59',
  critical: 'red',
};

export const GRADE_LABELS: Record<Diagnosis['grade'], string> = {
  A: 'Excellent',
  B: 'Strong',
  C: 'Fair',
  D: 'Needs attention',
  F: 'Critical',
};

export const GRADE_SEVERITY: Record<Diagnosis['grade'], TipSeverity> = {
  A: 'good',
  B: 'good',
  C: 'warning',
  D: 'serious',
  F: 'critical',
};

interface DiagnosticsPanelProps {
  diagnosis: Diagnosis;
}

export function DiagnosticsPanel({ diagnosis }: DiagnosticsPanelProps) {
  return (
    <Box flexDirection="column" marginBottom={1}>
      <Section title="Diagnostics" color="cyan" />
      <Text>
        {'  Performance Score: '}
        <Text bold color={TIP_COLORS[GRADE_SEVERITY[diagnosis.grade]]}>
          {diagnosis.score}/100 ({diagnosis.grade} ·{' '}
          {GRADE_LABELS[diagnosis.grade]})
        </Text>
      </Text>
      {diagnosis.tips.map((tip) => (
        <Text key={tip.text}>
          {'  '}
          {tip.icon} <Text color={TIP_COLORS[tip.severity]}>{tip.text}</Text>
        </Text>
      ))}
    </Box>
  );
}
