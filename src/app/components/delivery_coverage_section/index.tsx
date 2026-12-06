import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';

import { supabase } from '../../../lib/supabase';
import { t } from '../../i18n';
import type { DeliveryCoverage } from '../../models/data_types';
import styles from './styles';

type LocationOption = { id: string; name_ar: string; name_en: string };
type CoverageLevel = 'governorate' | 'city' | 'area';

export default function DeliveryCoverageSection({ language, value, onChange }: {
  language: 'en' | 'ar';
  value: DeliveryCoverage[];
  onChange: (coverage: DeliveryCoverage[]) => void;
}) {
  const [governorates, setGovernorates] = useState<LocationOption[]>([]);
  const [cities, setCities] = useState<LocationOption[]>([]);
  const [areas, setAreas] = useState<LocationOption[]>([]);
  const [level, setLevel] = useState<CoverageLevel>('governorate');
  const [governorateId, setGovernorateId] = useState('');
  const [cityId, setCityId] = useState('');
  const [areaId, setAreaId] = useState('');
  const [modal, setModal] = useState<'level' | 'governorate' | 'city' | 'area' | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const isArabic = language === 'ar';
  const direction = isArabic ? 'rtl' : 'ltr';
  const align = isArabic ? 'right' : 'left';
  const name = (item: LocationOption) => isArabic ? item.name_ar : item.name_en;

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    setLoading(true);
    void supabase.from('egypt_governorates').select('id,name_ar,name_en').eq('is_active', true).order('name_en')
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) setError(t('unableLoadLocations', language));
        else setGovernorates((data ?? []) as LocationOption[]);
        setLoading(false);
      });
    return () => { active = false; };
  }, [language]);

  useEffect(() => {
    setCityId(''); setAreaId(''); setCities([]); setAreas([]);
    if (!governorateId || !supabase) return;
    let active = true;
    void supabase.from('egypt_cities').select('id,name_ar,name_en').eq('is_active', true).eq('governorate_id', governorateId).order('name_en')
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) setError(t('unableLoadLocations', language));
        else setCities((data ?? []) as LocationOption[]);
      });
    return () => { active = false; };
  }, [governorateId]);

  useEffect(() => {
    setAreaId(''); setAreas([]);
    if (!cityId || !supabase) return;
    let active = true;
    void supabase.from('egypt_areas').select('id,name_ar,name_en').eq('is_active', true).eq('city_id', cityId).order('name_en')
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) setError(t('unableLoadLocations', language));
        else setAreas((data ?? []) as LocationOption[]);
      });
    return () => { active = false; };
  }, [cityId]);

  const normalize = (entries: DeliveryCoverage[]) => {
    let next = [...entries];
    if (!governorateId) return next;
    const governorate = governorates.find((item) => item.id === governorateId);
    const city = cities.find((item) => item.id === cityId);
    const area = areas.find((item) => item.id === areaId);
    if (level === 'governorate') {
      if (next.some((item) => item.governorateId === governorateId)) return next;
      next = next.filter((item) => item.governorateId !== governorateId);
      return [{ governorateId, governorateName: governorate ? name(governorate) : undefined }, ...next];
    }
    if (level === 'city') {
      if (!cityId) return next;
      if (next.some((item) => item.governorateId === governorateId && !item.cityId)) return next;
      next = next.filter((item) => !(item.governorateId === governorateId && item.cityId === cityId));
      next = next.filter((item) => !(item.governorateId === governorateId && item.cityId === cityId));
      next = next.filter((item) => !(item.governorateId === governorateId && item.cityId === cityId && item.areaId));
      next = [{ governorateId, cityId, governorateName: governorate ? name(governorate) : undefined, cityName: city ? name(city) : undefined }, ...next];
      return next;
    }
    if (!cityId || !areaId) return next;
    if (next.some((item) => item.governorateId === governorateId && (!item.cityId || (item.cityId === cityId && !item.areaId)))) return next;
    if (next.some((item) => item.governorateId === governorateId && item.cityId === cityId && item.areaId === areaId)) return next;
    return [{ governorateId, cityId, areaId, governorateName: governorate ? name(governorate) : undefined, cityName: city ? name(city) : undefined, areaName: area ? name(area) : undefined }, ...next];
  };

  const addCoverage = () => {
    setError('');
    if (!governorateId || (level !== 'governorate' && !cityId) || (level === 'area' && !areaId)) {
      setError(level === 'governorate' ? t('selectGovernorate', language) : level === 'city' ? t('selectCityDistrict', language) : t('allLocationFieldsRequired', language));
      return;
    }
    const duplicateOrCovered = value.some((item) =>
      (item.governorateId === governorateId && !item.cityId)
      || (level === 'city' && item.governorateId === governorateId && item.cityId === cityId)
      || (level === 'area' && item.governorateId === governorateId && item.cityId === cityId && item.areaId === areaId)
    );
    if (duplicateOrCovered) { setError(t('coverageRedundant', language)); return; }
    let next = normalize(value);
    if (level === 'governorate') next = [next.find((item) => item.governorateId === governorateId && !item.cityId) ?? { governorateId, governorateName: governorates.find((item) => item.id === governorateId) ? name(governorates.find((item) => item.id === governorateId)!) : undefined }, ...value.filter((item) => item.governorateId !== governorateId)];
    if (level === 'city') next = [{ governorateId, cityId, governorateName: governorates.find((item) => item.id === governorateId) ? name(governorates.find((item) => item.id === governorateId)!) : undefined, cityName: cities.find((item) => item.id === cityId) ? name(cities.find((item) => item.id === cityId)!) : undefined }, ...value.filter((item) => !(item.governorateId === governorateId && item.cityId === cityId))];
    if (level === 'area') next = [{ governorateId, cityId, areaId, governorateName: governorates.find((item) => item.id === governorateId) ? name(governorates.find((item) => item.id === governorateId)!) : undefined, cityName: cities.find((item) => item.id === cityId) ? name(cities.find((item) => item.id === cityId)!) : undefined, areaName: areas.find((item) => item.id === areaId) ? name(areas.find((item) => item.id === areaId)!) : undefined }, ...value];
    onChange(next);
  };

  const coverageLabel = (item: DeliveryCoverage) => {
    const governorateName = isArabic ? (item.governorateNameAr ?? item.governorateName ?? item.governorateId) : (item.governorateNameEn ?? item.governorateName ?? item.governorateId);
    const cityName = isArabic ? (item.cityNameAr ?? item.cityName ?? item.cityId) : (item.cityNameEn ?? item.cityName ?? item.cityId);
    const areaName = isArabic ? (item.areaNameAr ?? item.areaName ?? item.areaId) : (item.areaNameEn ?? item.areaName ?? item.areaId);
    if (!item.cityId) return `${governorateName} — ${t('coverageGovernorateAll', language)}`;
    if (!item.areaId) return `${governorateName} / ${cityName} — ${t('coverageCityAllAreas', language)}`;
    return `${governorateName} / ${cityName} / ${areaName} — ${t('coverageAreaOnly', language)}`;
  };

  const levelLabel = level === 'governorate' ? t('coverageGovernorateAll', language) : level === 'city' ? t('coverageCityAllAreas', language) : t('coverageAreaOnly', language);
  const options = modal === 'governorate' ? governorates : modal === 'city' ? cities : modal === 'area' ? areas : [];

  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { textAlign: align, writingDirection: direction }]}>{t('deliveryCoverage', language)}</Text>
      {error ? <Text style={[styles.error, { textAlign: align }]}>{error}</Text> : null}
      <Text style={[styles.label, { textAlign: align }]}>{t('deliveryCoverageLevel', language)}</Text>
      <TouchableOpacity style={styles.select} onPress={() => setModal('level')}><Text style={[styles.selectText, { textAlign: align }]}>{levelLabel}</Text><Ionicons name="chevron-down" size={18} color="#718096" /></TouchableOpacity>
      <Text style={[styles.label, { textAlign: align }]}>{t('governorate', language)}</Text>
      <TouchableOpacity style={styles.select} onPress={() => setModal('governorate')}><Text style={[styles.selectText, { textAlign: align }]}>{governorateId ? name(governorates.find((item) => item.id === governorateId)!) : t('selectGovernorate', language)}</Text><Ionicons name="chevron-down" size={18} color="#718096" /></TouchableOpacity>
      {level !== 'governorate' ? <><Text style={[styles.label, { textAlign: align }]}>{t('cityDistrict', language)}</Text><TouchableOpacity style={[styles.select, !governorateId && styles.disabled]} disabled={!governorateId} onPress={() => setModal('city')}><Text style={[styles.selectText, { textAlign: align }]}>{cityId ? name(cities.find((item) => item.id === cityId)!) : t('selectCityDistrict', language)}</Text><Ionicons name="chevron-down" size={18} color="#718096" /></TouchableOpacity></> : null}
      {level === 'area' ? <><Text style={[styles.label, { textAlign: align }]}>{t('areaNeighborhood', language)}</Text><TouchableOpacity style={[styles.select, !cityId && styles.disabled]} disabled={!cityId} onPress={() => setModal('area')}><Text style={[styles.selectText, { textAlign: align }]}>{areaId ? name(areas.find((item) => item.id === areaId)!) : t('selectAreaNeighborhood', language)}</Text><Ionicons name="chevron-down" size={18} color="#718096" /></TouchableOpacity></> : null}
      {loading ? <Text style={[styles.locationLoading, { textAlign: align }]}>{t('loadingLocations', language)}</Text> : null}
      <TouchableOpacity style={styles.addButton} onPress={addCoverage}><Ionicons name="add-circle-outline" size={20} color="#FFFFFF" /><Text style={styles.addButtonText}>{t('addDeliveryCoverage', language)}</Text></TouchableOpacity>
      {value.length === 0 ? <Text style={[styles.empty, { textAlign: align }]}>{t('noDeliveryCoverage', language)}</Text> : value.map((item, index) => <View key={`${item.governorateId}-${item.cityId ?? ''}-${item.areaId ?? ''}-${index}`} style={styles.entry}><Text style={[styles.entryText, { textAlign: align, writingDirection: direction }]}>{coverageLabel(item)}</Text><TouchableOpacity style={styles.removeButton} onPress={() => onChange(value.filter((_, itemIndex) => itemIndex !== index))} accessibilityLabel={t('removeDeliveryCoverage', language)}><Ionicons name="trash-outline" size={18} color="#C2410C" /></TouchableOpacity></View>)}

      <Modal visible={modal !== null} transparent animationType="fade" onRequestClose={() => setModal(null)}><View style={styles.modalBackdrop}><View style={[styles.modalCard, { direction }]}><Text style={[styles.modalTitle, { textAlign: align }]}>{modal === 'level' ? t('selectCoverageLevel', language) : modal === 'governorate' ? t('governorate', language) : modal === 'city' ? t('cityDistrict', language) : t('areaNeighborhood', language)}</Text><ScrollView>{modal === 'level' ? (['governorate', 'city', 'area'] as CoverageLevel[]).map((option) => <TouchableOpacity key={option} style={styles.option} onPress={() => { setLevel(option); if (option === 'governorate') { setCityId(''); setAreaId(''); } if (option === 'city') setAreaId(''); setModal(null); }}><Text style={[styles.optionText, { textAlign: align }]}>{option === 'governorate' ? t('coverageGovernorateAll', language) : option === 'city' ? t('coverageCityAllAreas', language) : t('coverageAreaOnly', language)}</Text><Ionicons name={level === option ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={level === option ? '#208AEF' : '#94A3B8'} /></TouchableOpacity>) : options.map((option) => <TouchableOpacity key={option.id} style={styles.option} onPress={() => { if (modal === 'governorate') { setGovernorateId(option.id); setCityId(''); setAreaId(''); } else if (modal === 'city') { setCityId(option.id); setAreaId(''); } else setAreaId(option.id); setModal(null); }}><Text style={[styles.optionText, { textAlign: align }]}>{name(option)}</Text></TouchableOpacity>)}</ScrollView></View></View></Modal>
    </View>
  );
}
