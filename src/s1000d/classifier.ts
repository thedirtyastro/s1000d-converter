import type { ClassifiedBlock, ContentCategory, DataModuleType, ExtractedBlock } from './types';

const IMPERATIVE_VERBS =
  /^(remove|install|disconnect|connect|inspect|check|verify|torque|tighten|loosen|clean|flush|apply|lubricate|replace|adjust|calibrate|test|measure|drain|bleed|secure|safety-wire|close|open|pressurize|depressurize|attach|detach|align|position|record|ensure|confirm)\b/i;

const MAINTENANCE_TERMS = /\b(maintenance|servicing|overhaul|scheduled|interval|lubrication|torque)\b/i;
const INSPECTION_TERMS = /\b(inspect|inspection|visual check|crack|corrosion|leakage|wear limit|tolerance|ndk)\b/i;
const REMOVAL_TERMS = /\b(remove|removal|disconnect|unbolt|extract|disassemble)\b/i;
const INSTALLATION_TERMS = /\b(install|installation|reinstall|connect|mount|torque|assemble)\b/i;
const TESTING_TERMS = /\b(test|functional test|operational check|leak check|bench test|pressure test)\b/i;
const TROUBLESHOOTING_TERMS = /\b(fault|troubleshoot|symptom|probable cause|isolation|remedy|diagnostic)\b/i;
const SPEC_TERMS = /\b(specification|operating pressure|rated|voltage|weight|dimensions|capacity|temperature range|psi|kpa|bar|nm|ft-lb|vdc|vac)\b/i;

export function classifyBlock(block: ExtractedBlock): ClassifiedBlock {
  const text = block.originalText.trim();

  if (block.isHeaderOrFooter) {
    return {
      blockId: block.id,
      category: 'general_info',
      confidence: 0.92,
      needsReview: false,
      userCorrected: false,
    };
  }

  // Explicit safety notices
  if (block.rawCategory === 'warning' || /^WARNING\s*[:\-–]?/i.test(text)) {
    return {
      blockId: block.id,
      category: 'warning',
      confidence: 0.97,
      needsReview: false,
      userCorrected: false,
    };
  }

  if (block.rawCategory === 'caution' || /^CAUTION\s*[:\-–]?/i.test(text)) {
    return {
      blockId: block.id,
      category: 'caution',
      confidence: 0.96,
      needsReview: false,
      userCorrected: false,
    };
  }

  if (block.rawCategory === 'note' || /^NOTE\s*[:\-–]?/i.test(text)) {
    return {
      blockId: block.id,
      category: 'note',
      confidence: 0.95,
      needsReview: false,
      userCorrected: false,
    };
  }

  if (block.rawCategory === 'table') {
    return {
      blockId: block.id,
      category: 'table',
      confidence: 0.9,
      needsReview: false,
      userCorrected: false,
    };
  }

  if (block.rawCategory === 'figure' || /^(Fig\.|Figure|ICN-)\s*\d*/i.test(text)) {
    return {
      blockId: block.id,
      category: 'figure',
      confidence: 0.89,
      needsReview: false,
      userCorrected: false,
    };
  }

  if (block.rawCategory === 'reference' || /^(Ref\.|Reference|DMC-|ATA\s+\d{2})/i.test(text)) {
    return {
      blockId: block.id,
      category: 'reference',
      confidence: 0.85,
      needsReview: false,
      userCorrected: false,
    };
  }

  // Carefully distinguish numbered paragraphs that are specs/descriptions from real procedural steps
  const strippedNumber = text.replace(/^(\d+(?:\.\d+)*[.)]\s*|\([a-z0-9]+\)\s*)/i, '').trim();
  const startsWithNumber = strippedNumber !== text;

  if (startsWithNumber) {
    if (IMPERATIVE_VERBS.test(strippedNumber)) {
      let category: ContentCategory = 'procedure_step';
      if (REMOVAL_TERMS.test(strippedNumber)) category = 'removal';
      else if (INSTALLATION_TERMS.test(strippedNumber)) category = 'installation';
      else if (INSPECTION_TERMS.test(strippedNumber)) category = 'inspection';
      else if (TESTING_TERMS.test(strippedNumber)) category = 'testing';
      return {
        blockId: block.id,
        category,
        confidence: 0.88,
        needsReview: false,
        userCorrected: false,
      };
    }

    if (SPEC_TERMS.test(strippedNumber) || /:\s*[\d.]/.test(strippedNumber)) {
      return {
        blockId: block.id,
        category: 'technical_spec',
        confidence: 0.82,
        needsReview: false,
        userCorrected: false,
      };
    }

    // Numbered item without clear imperative verb or clear spec pattern -> flag for human review
    return {
      blockId: block.id,
      category: 'needs_review',
      confidence: 0.58,
      needsReview: true,
      userCorrected: false,
      reviewerNote: 'Numbered block does not clearly match an imperative procedural step or technical specification.',
    };
  }

  if (block.rawCategory === 'list') {
    return {
      blockId: block.id,
      category: 'list',
      confidence: 0.84,
      needsReview: false,
      userCorrected: false,
    };
  }

  if (IMPERATIVE_VERBS.test(text) && text.length < 320) {
    return {
      blockId: block.id,
      category: 'procedure_step',
      confidence: 0.81,
      needsReview: false,
      userCorrected: false,
    };
  }

  if (TROUBLESHOOTING_TERMS.test(text)) {
    return {
      blockId: block.id,
      category: 'troubleshooting',
      confidence: 0.76,
      needsReview: false,
      userCorrected: false,
    };
  }

  if (SPEC_TERMS.test(text)) {
    return {
      blockId: block.id,
      category: 'technical_spec',
      confidence: 0.82,
      needsReview: false,
      userCorrected: false,
    };
  }

  if (MAINTENANCE_TERMS.test(text) && !block.isBold) {
    return {
      blockId: block.id,
      category: 'maintenance',
      confidence: 0.75,
      needsReview: false,
      userCorrected: false,
    };
  }

  if (/\b(consists of|comprises|mounted on|housing|valve|actuator|assembly|sensor|component)\b/i.test(text)) {
    return {
      blockId: block.id,
      category: 'component_description',
      confidence: 0.8,
      needsReview: false,
      userCorrected: false,
    };
  }

  if (/\b(operates|function|purpose|provides|controls|regulates|supplies)\b/i.test(text)) {
    return {
      blockId: block.id,
      category: 'functional_description',
      confidence: 0.79,
      needsReview: false,
      userCorrected: false,
    };
  }

  if (block.rawCategory === 'heading') {
    return {
      blockId: block.id,
      category: 'system_description',
      confidence: 0.78,
      needsReview: false,
      userCorrected: false,
    };
  }

  if (text.length < 18) {
    return {
      blockId: block.id,
      category: 'needs_review',
      confidence: 0.45,
      needsReview: true,
      userCorrected: false,
      reviewerNote: 'Short text fragment requires technical author classification.',
    };
  }

  return {
    blockId: block.id,
    category: 'system_description',
    confidence: 0.74,
    needsReview: false,
    userCorrected: false,
  };
}

export function classifyExtractedBlocks(blocks: ExtractedBlock[]): {
  classifications: ClassifiedBlock[];
  recommendedDmType: DataModuleType;
  needsReviewCount: number;
} {
  const classifications = blocks.map(classifyBlock);
  let proceduralScore = 0;
  let descriptiveScore = 0;
  let faultScore = 0;

  for (const c of classifications) {
    if (
      c.category === 'procedure_step' ||
      c.category === 'removal' ||
      c.category === 'installation' ||
      c.category === 'inspection' ||
      c.category === 'testing' ||
      c.category === 'cleaning' ||
      c.category === 'replacement'
    ) {
      proceduralScore += 1;
    } else if (c.category === 'troubleshooting') {
      faultScore += 1;
    } else if (
      c.category === 'system_description' ||
      c.category === 'component_description' ||
      c.category === 'functional_description' ||
      c.category === 'technical_spec'
    ) {
      descriptiveScore += 1;
    }
  }

  let recommendedDmType: DataModuleType = 'descriptive';
  if (faultScore >= 3 && faultScore > proceduralScore) {
    recommendedDmType = 'fault';
  } else if (proceduralScore >= 2 && proceduralScore >= descriptiveScore * 0.6) {
    recommendedDmType = 'procedural';
  }

  const needsReviewCount = classifications.filter((c) => c.needsReview).length;
  return { classifications, recommendedDmType, needsReviewCount };
}
