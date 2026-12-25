export type Locale = 'zh' | 'en';

export interface PresetTranslation {
  title: string;
  description: string;
}

export interface TranslationSchema {
  app: {
    name: string;
    tagline: string;
    subtitle: string;
    privacyBadge: string;
    offlineReady: string;
    multiThreadBadge: string;
    singleThreadBadge: string;
    installPwa: string;
    githubLink: string;
  };
  nav: {
    workbench: string;
    scratchpad: string;
    presets: string;
    batchTools: string;
    pdfMerge: string;
    imagesToPdf: string;
    themeDark: string;
    themeLight: string;
    languageToggle: string;
    languageToggleAria: string;
  };
  dropzone: {
    title: string;
    subtitle: string;
    browseFiles: string;
    tryDemoFiles: string;
    pasteHint: string;
    draggingTitle: string;
    supportedSummary: string;
  };
  categories: {
    all: string;
    image: string;
    video: string;
    audio: string;
    pdf: string;
    data: string;
    text: string;
  };
  presets: {
    title: string;
    subtitle: string;
    applyHint: string;
    items: {
      webpCompress: PresetTranslation;
      videoToGif: PresetTranslation;
      extractMp3: PresetTranslation;
      compressMp4: PresetTranslation;
      imagesToPdf: PresetTranslation;
      pdfToPng: PresetTranslation;
      jsonToYaml: PresetTranslation;
      csvToJson: PresetTranslation;
      stripExif: PresetTranslation;
      compressUnder500kb: PresetTranslation;
      extractLosslessAudio: PresetTranslation;
    };
  };
  queue: {
    title: string;
    emptyTitle: string;
    emptySubtitle: string;
    addMore: string;
    convertAll: string;
    cancelAll: string;
    clearCompleted: string;
    clearAll: string;
    downloadAllZip: string;
    applyTargetToCategory: string;
    itemCount: string;
    totalInput: string;
    totalOutput: string;
    totalSaved: string;
    pending: string;
    loadingEngine: string;
    processing: string;
    done: string;
    error: string;
    retry: string;
    preview: string;
    download: string;
    remove: string;
    settings: string;
    beforeAfter: string;
    exifStripped: string;
    multiFileZipHint: string;
    targetFormat: string;
    convertOne: string;
    downloadZip: string;
  };
  options: {
    image: {
      quality: string;
      targetSize: string;
      targetSizePlaceholder: string;
      targetSizeHint: string;
      targetSizeClear: string;
      targetSizeAutoBadge: string;
      resize: string;
      width: string;
      height: string;
      scalePercent: string;
      keepAspectRatio: string;
      rotate: string;
      flipH: string;
      flipV: string;
      stripMetadata: string;
      icoSizes: string;
      backgroundColor: string;
      avifUnsupportedNote: string;
    };
    video: {
      qualityCrf: string;
      crfHint: string;
      resolution: string;
      original: string;
      fps: string;
      muteAudio: string;
      trimStart: string;
      trimEnd: string;
      gifWidth: string;
      gifFps: string;
      ffmpegFirstLoadHint: string;
    };
    audio: {
      bitrate: string;
      sampleRate: string;
      channels: string;
      mono: string;
      stereo: string;
      streamCopy: string;
      streamCopyHint: string;
      streamCopyBadge: string;
      streamCopyFallbackBadge: string;
      trimStart: string;
      trimEnd: string;
    };
    pdf: {
      mode: string;
      toImages: string;
      split: string;
      merge: string;
      imagesToPdf: string;
      imageFormat: string;
      renderScale: string;
      pageRange: string;
      pageRangePlaceholder: string;
      pageSize: string;
      pageSizeFit: string;
      margin: string;
      mergeSelectedBtn: string;
      imagesToPdfBtn: string;
    };
    data: {
      prettyPrint: string;
      indent: string;
      csvDelimiter: string;
      delimiterComma: string;
      delimiterSemicolon: string;
      delimiterTab: string;
      sourceEncoding: string;
      targetEncoding: string;
      addBom: string;
    };
  };
  scratchpad: {
    title: string;
    subtitle: string;
    inputFormat: string;
    outputFormat: string;
    inputPlaceholder: string;
    outputPlaceholder: string;
    convert: string;
    swap: string;
    copy: string;
    copied: string;
    download: string;
    formatError: string;
    loadSample: string;
  };
  preview: {
    title: string;
    original: string;
    converted: string;
    splitCompare: string;
    sideBySide: string;
    sizeBefore: string;
    sizeAfter: string;
    savings: string;
    duration: string;
    metadata: string;
    close: string;
    downloadResult: string;
  };
  errors: {
    unsupportedFormat: string;
    conversionFailed: string;
    ffmpegLoadFailed: string;
    heicFailed: string;
    pdfInvalid: string;
    emptyInput: string;
    browserUnsupportedAvif: string;
  };
  footer: {
    privacyStatement: string;
    openSource: string;
    poweredBy: string;
  };
}
