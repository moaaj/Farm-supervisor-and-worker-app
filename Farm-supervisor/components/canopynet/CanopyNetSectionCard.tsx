import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { CanopySectionResult } from '@/utils/canopyNetHelpers';

const STATUS_COLORS: Record<CanopySectionResult['status'], string> = {
  ok: '#2E7D32',
  auth_required: '#F57C00',
  error: '#C62828',
  loading: '#757575',
};

const STATUS_LABELS: Record<CanopySectionResult['status'], string> = {
  ok: 'Live',
  auth_required: 'Auth required',
  error: 'Error',
  loading: 'Loading',
};

type Props = {
  section: CanopySectionResult;
};

export function CanopyNetSectionCard({ section }: Props) {
  const color = STATUS_COLORS[section.status];

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.label}>{section.label}</Text>
        <View style={[styles.badge, { backgroundColor: color }]}>
          <Text style={styles.badgeText}>{STATUS_LABELS[section.status]}</Text>
        </View>
      </View>
      {section.status === 'ok' && (
        <Text style={styles.count}>{section.count} record{section.count === 1 ? '' : 's'}</Text>
      )}
      <Text style={styles.preview} numberOfLines={3}>
        {section.preview}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E8E8E8',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 2,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  label: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1B5E20',
    flex: 1,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    marginLeft: 8,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  count: {
    fontSize: 13,
    fontWeight: '600',
    color: '#388E3C',
    marginBottom: 4,
  },
  preview: {
    fontSize: 12,
    color: '#616161',
    lineHeight: 17,
  },
});
