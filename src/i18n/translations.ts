import type { AppLang, NearbyPlaceCategory } from '../types';

export interface CopySet {
  navRoutes: string;
  navLiveMap: string;
  navHowItWorks: string;
  navPhotos: string;
  signIn: string;
  verified: string;
  openFullScreenMap: string;
  changeAccount: string;
  signOut: string;
  openingTagline: string;
  heroTitle: string;
  heroSubtitle: string;
  heroFindRoute: string;
  heroOpenFullMap: string;
  heroTalkHindi: string;
  heroCopyLink: string;
  heroCopied: string;
  deviceLabel: string;
  roomLabel: string;
  liveStatus: string;
  connecting: string;
  onlineCount: string;
  mapSectionTitle: string;
  mapSectionDesc: string;
  connectedLabel: string;
  reconnecting: string;
  peopleOnline: string;
  howTitle: string;
  howSubtitle: string;
  step1Eyebrow: string;
  step1Title: string;
  step1Desc: string;
  step2Eyebrow: string;
  step2Title: string;
  step2Desc: string;
  step3Eyebrow: string;
  step3Title: string;
  step3Desc: string;
  safetyTitle: string;
  safetyDesc: string;
  filterAll: string;
  filterBright: string;
  filterShop: string;
  filterHelp: string;
  filterCareful: string;
  seeOnMap: string;
  footerTagline: string;
  footerRoutes: string;
  footerFullMap: string;
  footerRules: string;
  photosTitle: string;
  photosDesc: string;
  zoom: string;
  close: string;
  // Map workspace
  panelTitle: string;
  fullMap: string;
  closeFullMap: string;
  tabRoutes: string;
  tabNearby: string;
  tabLiveSync: string;
  startFrom: string;
  startPlaceholder: string;
  useMyGps: string;
  goTo: string;
  goToPlaceholder: string;
  clear: string;
  modeWalk: string;
  modeBike: string;
  modeCar: string;
  showSafeRoutes: string;
  findingRoads: string;
  colorsHeading: string;
  greenExplain: string;
  saffronExplain: string;
  navyExplain: string;
  tryExample: string;
  stepsTitle: string;
  speakSteps: string;
  stopSpeaking: string;
  brightSuffix: string;
  openShopsSuffix: string;
  // Nearby Safe Places
  nearbyTitle: string;
  nearbyDesc: string;
  nearbySearching: string;
  nearbyEmpty: string;
  nearbyPrompt: string;
  nearbyOpenNow: string;
  nearbyClosedNow: string;
  nearbySafeRouteHere: string;
  nearbyShowOnMap: string;
  nearbyRefresh: string;
  nearbyRadiusNote: string;
  categories: Record<NearbyPlaceCategory, { label: string; shortLabel: string }>;
  // Live Sharing tab
  shareRoomLink: string;
  copyShareLink: string;
  linkCopied: string;
  roomPlaceholder: string;
  join: string;
  shareHelpText: string;
  guestUser: string;
  liveSharingReady: string;
  change: string;
  startLiveGps: string;
  liveGpsOn: string;
  testMovingPin: string;
  stopTest: string;
  hideWalkLine: string;
  showWalkLine: string;
  clearLine: string;
  peopleOnlineHeader: string;
  stopFollowing: string;
  youTag: string;
  tapStartOrMap: string;
  moveMyPin: string;
  addRoadNote: string;
  traffic: string;
  roadView: string;
  satelliteView: string;
  centerMap: string;
  tapMapToDrop: string;
  // Voice Sathi Companion
  sathiTitle: string;
  sathiSubtitle: string;
  sathiVoiceOn: string;
  sathiVoiceOff: string;
  sathiPlaceholder: string;
  sathiListening: string;
  sathiTapToSpeak: string;
  sathiStopMic: string;
  sathiReadMyRoute: string;
  sathiListen: string;
  sathiThinking: string;
  sathiWelcome: string;
  sathiLauncherLabel: string;
  liveCallStart: string;
  liveCallEnd: string;
  liveCallConnecting: string;
  liveCallActive: string;
  liveCallMute: string;
  liveCallUnmute: string;
  liveCallHint: string;
  sathiQuickNearby: string;
  sathiQuickRoutes: string;
  sathiQuickShare: string;
  noteAddedMap: string;
  sathiChips: { label: string; prompt: string }[];
}

export const COPY: Record<AppLang, CopySet> = {
  en: {
    navRoutes: 'Safe Routes',
    navLiveMap: 'Live Map',
    navHowItWorks: 'How It Works',
    navPhotos: 'App Photos',
    signIn: 'Sign In',
    verified: 'Verified',
    openFullScreenMap: 'Open Full-Screen Map',
    changeAccount: 'Change Account / Phone',
    signOut: 'Sign Out',
    openingTagline: 'Safe, well-lit roads and live family map sharing',
    heroTitle: 'Walk Safe Roads. Share Live Location.',
    heroSubtitle:
      'Type where you want to start and go to see bright safe roads on Google Maps, find nearby police & hospitals in one tap, or talk live in Hindi or English.',
    heroFindRoute: 'Find Safe Route',
    heroOpenFullMap: 'Open Full Map',
    heroTalkHindi: 'Talk in Hindi / EN',
    heroCopyLink: 'Copy Share Link',
    heroCopied: 'Link Copied',
    deviceLabel: 'Device',
    roomLabel: 'Room',
    liveStatus: 'Live',
    connecting: 'Connecting...',
    onlineCount: 'online',
    mapSectionTitle: 'Safe Routes, Nearby Help & Live Map',
    mapSectionDesc:
      'Check well-lit roads, tap once to see nearby Police, Hospitals, Metro or 24x7 spots, or share your live GPS pin.',
    connectedLabel: 'Connected',
    reconnecting: 'Reconnecting...',
    peopleOnline: 'people online',
    howTitle: 'How to Use SafeRoute in 3 Easy Steps',
    howSubtitle: 'Simple words and clear colors so anyone can check safe roads and share their trip.',
    step1Eyebrow: 'Step 1. Start & End Place',
    step1Title: 'Type or tap My GPS',
    step1Desc: 'Type your starting place or tap "Use My GPS", then type where you want to go.',
    step2Eyebrow: 'Step 2. Check Road Colors & Nearby Help',
    step2Title: 'Green means a bright, safe road',
    step2Desc:
      'Green is the brightest road with street lights and open shops. Saffron is a second main road, Navy Blue is fastest, and Nearby Help shows Police and Hospitals.',
    step3Eyebrow: 'Step 3. Share Live & Voice Guide',
    step3Title: 'Send one link or talk in Hindi',
    step3Desc:
      'Copy your share link for family on WhatsApp, or open SafeRoute Sathi to talk and listen to road guidance in natural Hindi.',
    safetyTitle: 'Street Safety Notes',
    safetyDesc: 'Helpful notes about street lights, open shops, and dark roads shared by people nearby.',
    filterAll: 'All Notes',
    filterBright: 'Bright Road (Green)',
    filterShop: 'Open Shop (Navy)',
    filterHelp: 'Help Point',
    filterCareful: 'Be Careful (Saffron)',
    seeOnMap: 'See on Map',
    footerTagline: 'Safe walking roads & live family map sharing',
    footerRoutes: 'Safe Routes',
    footerFullMap: 'Full Map',
    footerRules: 'Google Maps Rules',
    photosTitle: 'Photos of SafeRoute',
    photosDesc: 'Simple maps, clear road colors, and easy live sharing on any phone or computer.',
    zoom: 'Zoom',
    close: 'Close',
    panelTitle: 'Routes, Help & Live Map',
    fullMap: 'Full Map',
    closeFullMap: 'Close Full Map',
    tabRoutes: 'Safe Routes',
    tabNearby: 'Nearby Help',
    tabLiveSync: 'Live Share',
    startFrom: 'Start From',
    startPlaceholder: 'Type starting road or place...',
    useMyGps: 'Use My GPS',
    goTo: 'Go To',
    goToPlaceholder: 'Type where you want to go...',
    clear: 'Clear',
    modeWalk: 'Walk',
    modeBike: 'Bike',
    modeCar: 'Car',
    showSafeRoutes: 'Show Safe Routes',
    findingRoads: 'Finding Safe Roads...',
    colorsHeading: 'What the Road Colors Mean',
    greenExplain: 'Brightest safe road with street lights and open shops',
    saffronExplain: 'Second busy main road',
    navyExplain: 'Shortest and fastest road',
    tryExample: 'Try an Example Route:',
    stepsTitle: 'Step-by-Step Directions',
    speakSteps: 'Speak Route',
    stopSpeaking: 'Stop Voice',
    brightSuffix: '% bright',
    openShopsSuffix: 'open shops',
    nearbyTitle: 'Nearby Safe Places on Google Maps',
    nearbyDesc: 'Tap any button below to find real places near your GPS or map area.',
    nearbySearching: 'Checking Google Maps nearby...',
    nearbyEmpty: 'No places of this type found within 2.5 km here. Try moving the map or picking another category.',
    nearbyPrompt: 'Tap Police, Hospital, Metro/Bus, or 24x7 Fuel & Cafe to see safe spots around you.',
    nearbyOpenNow: 'Open now',
    nearbyClosedNow: 'Closed now',
    nearbySafeRouteHere: 'Safe Route Here',
    nearbyShowOnMap: 'Show Pin',
    nearbyRefresh: 'Search Current Map Area',
    nearbyRadiusNote: 'Within 2.5 km of active pin/map center',
    categories: {
      police: { label: 'Police Stations', shortLabel: 'Police' },
      hospital: { label: 'Hospital & Medical', shortLabel: 'Hospital' },
      transit: { label: 'Metro / Bus / Train', shortLabel: 'Metro/Bus' },
      open24: { label: 'Petrol & Cafes', shortLabel: '24x7 Spots' },
    },
    shareRoomLink: 'Share Room Link',
    copyShareLink: 'Copy Share Link',
    linkCopied: 'Link Copied',
    roomPlaceholder: 'Room name (like home-walk)',
    join: 'Join',
    shareHelpText:
      'Send this link to family or friends. They can open it on any phone or computer to watch your live pin move.',
    guestUser: 'Guest User',
    liveSharingReady: 'Live sharing is ready',
    change: 'Change',
    startLiveGps: 'Start Live GPS',
    liveGpsOn: 'Live GPS On',
    testMovingPin: 'Test Moving Pin',
    stopTest: 'Stop Test',
    hideWalkLine: 'Hide Walk Line',
    showWalkLine: 'Show Walk Line',
    clearLine: 'Clear Line',
    peopleOnlineHeader: 'People Online',
    stopFollowing: 'Stop Following',
    youTag: 'You',
    tapStartOrMap: 'Tap "Start Live GPS" or tap anywhere on the map to show your pin.',
    moveMyPin: 'Move My Pin',
    addRoadNote: 'Add Road Note',
    traffic: 'Traffic',
    roadView: 'Road',
    satelliteView: 'Satellite',
    centerMap: 'Center Map',
    tapMapToDrop: 'Tap anywhere on the map to add note',
    sathiTitle: 'SafeRoute Sathi',
    sathiSubtitle: 'Fast Hindi & English Voice Guide',
    sathiVoiceOn: 'Voice On',
    sathiVoiceOff: 'Muted',
    sathiPlaceholder: 'Ask in Hindi or English... (e.g. Mere paas safe rasta kaunsa hai?)',
    sathiListening: 'Listening... speak now',
    sathiTapToSpeak: 'Speak',
    sathiStopMic: 'Stop',
    sathiReadMyRoute: 'Speak Active Route',
    sathiListen: 'Listen',
    sathiThinking: 'Replying...',
    sathiWelcome:
      'Namaste! Main SafeRoute Sathi hoon. Call par seedha baat karein ya likhkar poochein — safe rasta, pass ka police/hospital ya night safety, sab turant bataunga.',
    sathiLauncherLabel: 'Talk in Hindi / EN',
    liveCallStart: 'Live Voice Call',
    liveCallEnd: 'End Call',
    liveCallConnecting: 'Connecting Call...',
    liveCallActive: 'Live Call On — Speak naturally',
    liveCallMute: 'Mute Mic',
    liveCallUnmute: 'Unmute',
    liveCallHint: 'Speak freely in Hindi or English — you can interrupt anytime like a real phone call.',
    sathiQuickNearby: 'Nearby Police / Hospital',
    sathiQuickRoutes: 'Open Safe Routes',
    sathiQuickShare: 'Share Live Pin',
    noteAddedMap: 'Safety note added on the map.',
    sathiChips: [
      { label: 'CP to India Gate route', prompt: 'Connaught Place se India Gate ka walking safe route dikhao.' },
      { label: 'Satellite + Traffic', prompt: 'Map par Satellite view aur Traffic dono chalu kar do.' },
      { label: 'Nearby Police', prompt: 'Mere paas sabse nazdeek Police Station dikhao.' },
    ],
  },
  hi: {
    navRoutes: 'सुरक्षित रास्ते',
    navLiveMap: 'लाइव मैप',
    navHowItWorks: 'कैसे चलाएँ',
    navPhotos: 'ऐप फोटो',
    signIn: 'साइन इन',
    verified: 'वेरिफाइड',
    openFullScreenMap: 'पूरा मैप खोलें',
    changeAccount: 'खाता / नंबर बदलें',
    signOut: 'बाहर निकलें',
    openingTagline: 'रोशनी वाले सुरक्षित रास्ते और परिवार संग लाइव लोकेशन',
    heroTitle: 'सुरक्षित रास्ते चलें। लाइव लोकेशन शेयर करें।',
    heroSubtitle:
      'शुरू और मंज़िल लिखकर Google Maps पर सबसे सुरक्षित रास्ता देखें, एक टैप में पास का पुलिस थाना या अस्पताल ढूँढें, या सीधे हिंदी में बोलकर बात करें।',
    heroFindRoute: 'सुरक्षित रास्ता देखें',
    heroOpenFullMap: 'पूरा मैप खोलें',
    heroTalkHindi: 'हिंदी में बोलकर पूछें',
    heroCopyLink: 'शेयर लिंक कॉपी करें',
    heroCopied: 'लिंक कॉपी हुआ',
    deviceLabel: 'डिवाइस',
    roomLabel: 'रूम',
    liveStatus: 'लाइव',
    connecting: 'जुड़ रहा है...',
    onlineCount: 'ऑनलाइन',
    mapSectionTitle: 'सुरक्षित रास्ते, पास की मदद और लाइव मैप',
    mapSectionDesc:
      'रोशनी वाली सड़कें चुनें, एक टैप में पास का थाना, अस्पताल, मेट्रो या 24x7 दुकान देखें, या लाइव GPS शेयर करें।',
    connectedLabel: 'जुड़ा हुआ',
    reconnecting: 'फिर से जुड़ रहा है...',
    peopleOnline: 'लोग ऑनलाइन',
    howTitle: '3 आसान कदमों में SafeRoute चलाएँ',
    howSubtitle: 'सरल हिंदी-अंग्रेज़ी और साफ रंगों से कोई भी आसानी से सुरक्षित रास्ता देख सकता है।',
    step1Eyebrow: 'कदम 1. शुरू और मंज़िल',
    step1Title: 'जगह लिखें या My GPS दबाएँ',
    step1Desc: 'जहाँ से चलना है वह जगह लिखें या "मेरा GPS" दबाएँ, फिर जहाँ जाना है वह लिखें।',
    step2Eyebrow: 'कदम 2. सड़क के रंग और पास की मदद देखें',
    step2Title: 'हरा रंग मतलब रोशनी वाला सुरक्षित रास्ता',
    step2Desc:
      'हरा रास्ता सबसे सुरक्षित और रोशनी वाला है। केसरिया दूसरा मुख्य रास्ता, नीला सबसे छोटा रास्ता है, और पास की मदद में थाना व अस्पताल दिखते हैं।',
    step3Eyebrow: 'कदम 3. लाइव शेयर और हिंदी आवाज़',
    step3Title: 'एक लिंक भेजें या हिंदी में बात करें',
    step3Desc:
      'परिवार को WhatsApp पर लिंक भेजें या SafeRoute साथी खोलकर सीधे हिंदी में सवाल पूछें और सुनें।',
    safetyTitle: 'सड़क की सुरक्षा जानकारी',
    safetyDesc: 'आस-पास के लोगों द्वारा शेयर की गई स्ट्रीट लाइट और खुली दुकानों की जानकारी।',
    filterAll: 'सभी नोट्स',
    filterBright: 'रोशनी वाली सड़क (हरा)',
    filterShop: 'खुली दुकान (नीला)',
    filterHelp: 'मदद केंद्र',
    filterCareful: 'सावधान रहें (केसरिया)',
    seeOnMap: 'मैप पर देखें',
    footerTagline: 'सुरक्षित पैदल रास्ते और परिवार के साथ लाइव मैप',
    footerRoutes: 'सुरक्षित रास्ते',
    footerFullMap: 'पूरा मैप',
    footerRules: 'Google Maps नियम',
    photosTitle: 'SafeRoute की झलक',
    photosDesc: 'आसान मैप, साफ रंग और किसी भी फोन या लैपटॉप पर लाइव शेयरिंग।',
    zoom: 'बड़ा देखें',
    close: 'बंद करें',
    panelTitle: 'रास्ते, मदद और लाइव मैप',
    fullMap: 'पूरा मैप',
    closeFullMap: 'पूरा मैप बंद करें',
    tabRoutes: 'सुरक्षित रास्ते',
    tabNearby: 'पास की मदद',
    tabLiveSync: 'लाइव शेयर',
    startFrom: 'कहाँ से चलें',
    startPlaceholder: 'शुरुआती जगह या सड़क लिखें...',
    useMyGps: 'मेरा GPS लें',
    goTo: 'कहाँ जाना है',
    goToPlaceholder: 'मंज़िल का नाम लिखें...',
    clear: 'साफ करें',
    modeWalk: 'पैदल',
    modeBike: 'बाइक',
    modeCar: 'कार',
    showSafeRoutes: 'सुरक्षित रास्ते दिखाएँ',
    findingRoads: 'रास्ते खोज रहे हैं...',
    colorsHeading: 'सड़क के रंगों का मतलब',
    greenExplain: 'सबसे सुरक्षित, रोशनी और खुली दुकानों वाली सड़क',
    saffronExplain: 'दूसरा बड़ा और चलता हुआ मुख्य रास्ता',
    navyExplain: 'सबसे छोटा और तेज़ रास्ता',
    tryExample: 'एक उदाहरण रास्ता आज़माएँ:',
    stepsTitle: 'रास्ते के कदम',
    speakSteps: 'रास्ता सुनें',
    stopSpeaking: 'आवाज़ रोकें',
    brightSuffix: '% रोशनी',
    openShopsSuffix: 'खुली दुकानें',
    nearbyTitle: 'पास की सुरक्षित जगहें (Google Maps)',
    nearbyDesc: 'अपनी लोकेशन या मैप के पास की असली जगहें देखने के लिए नीचे दबाएँ।',
    nearbySearching: 'Google Maps पर पास में खोज रहे हैं...',
    nearbyEmpty: 'यहाँ 2.5 किमी के अंदर यह जगह नहीं मिली। मैप को थोड़ा खिसकाकर फिर खोजें।',
    nearbyPrompt: 'पास का थाना, अस्पताल, मेट्रो/बस या पेट्रोल पंप देखने के लिए ऊपर बटन दबाएँ।',
    nearbyOpenNow: 'अभी खुला है',
    nearbyClosedNow: 'अभी बंद है',
    nearbySafeRouteHere: 'यहाँ का सुरक्षित रास्ता',
    nearbyShowOnMap: 'पिन देखें',
    nearbyRefresh: 'इस मैप क्षेत्र में फिर खोजें',
    nearbyRadiusNote: 'सक्रिय पिन या मैप केंद्र से 2.5 किमी के अंदर',
    categories: {
      police: { label: 'पुलिस स्टेशन', shortLabel: 'पुलिस' },
      hospital: { label: 'अस्पताल और दवा', shortLabel: 'अस्पताल' },
      transit: { label: 'मेट्रो / बस / स्टेशन', shortLabel: 'मेट्रो-बस' },
      open24: { label: 'पेट्रोल पंप / कैफे', shortLabel: '24x7 जगहें' },
    },
    shareRoomLink: 'रूम का लिंक शेयर करें',
    copyShareLink: 'शेयर लिंक कॉपी करें',
    linkCopied: 'लिंक कॉपी हो गया',
    roomPlaceholder: 'रूम का नाम (जैसे ghar-walk)',
    join: 'जुड़ें',
    shareHelpText:
      'यह लिंक परिवार या दोस्तों को भेजें। वे किसी भी फोन पर आपका लाइव पिन चलते हुए देख सकते हैं।',
    guestUser: 'गेस्ट यूज़र',
    liveSharingReady: 'लाइव शेयरिंग तैयार है',
    change: 'बदलें',
    startLiveGps: 'लाइव GPS चालू करें',
    liveGpsOn: 'लाइव GPS चालू',
    testMovingPin: 'पिन चलाकर देखें',
    stopTest: 'टेस्ट रोकें',
    hideWalkLine: 'लाइन छुपाएँ',
    showWalkLine: 'लाइन दिखाएँ',
    clearLine: 'लाइन साफ करें',
    peopleOnlineHeader: 'ऑनलाइन लोग',
    stopFollowing: 'फॉलो बंद करें',
    youTag: 'आप',
    tapStartOrMap: 'अपना पिन दिखाने के लिए "लाइव GPS चालू करें" दबाएँ या मैप पर टैप करें।',
    moveMyPin: 'मेरा पिन हिलाएँ',
    addRoadNote: 'सड़क नोट जोड़ें',
    traffic: 'ट्रैफिक',
    roadView: 'सड़क',
    satelliteView: 'सैटेलाइट',
    centerMap: 'मैप बीच में लाएँ',
    tapMapToDrop: 'नोट जोड़ने के लिए मैप पर कहीं भी टैप करें',
    sathiTitle: 'SafeRoute साथी',
    sathiSubtitle: 'तेज़ हिंदी और अंग्रेज़ी आवाज़ गाइड',
    sathiVoiceOn: 'आवाज़ चालू',
    sathiVoiceOff: 'आवाज़ बंद',
    sathiPlaceholder: 'हिंदी या अंग्रेज़ी में पूछें... (जैसे मेरे पास सुरक्षित रास्ता कौन सा है?)',
    sathiListening: 'सुन रहे हैं... अब बोलें',
    sathiTapToSpeak: 'बोलें',
    sathiStopMic: 'रोकें',
    sathiReadMyRoute: 'मेरा रास्ता बोलकर सुनें',
    sathiListen: 'सुनें',
    sathiThinking: 'जवाब आ रहा है...',
    sathiWelcome:
      'नमस्ते! मैं SafeRoute साथी हूँ। ऊपर Live Voice Call दबाकर सीधे फोन कॉल की तरह बात करें या नीचे लिखकर पूछें — मैं बिल्कुल आम इंसान की तरह तुरंत जवाब दूँगा।',
    sathiLauncherLabel: 'हिंदी में बोलें',
    liveCallStart: 'लाइव वॉइस कॉल',
    liveCallEnd: 'कॉल काटें',
    liveCallConnecting: 'कॉल जुड़ रही है...',
    liveCallActive: 'लाइव कॉल चालू — सीधे बोलें',
    liveCallMute: 'माइक म्यूट',
    liveCallUnmute: 'माइक चालू',
    liveCallHint: 'फोन कॉल की तरह हिंदी या अंग्रेज़ी में बोलें — आप बीच में टोककर भी पूछ सकते हैं।',
    sathiQuickNearby: 'पास का थाना / अस्पताल',
    sathiQuickRoutes: 'सुरक्षित रास्ता देखें',
    sathiQuickShare: 'लाइव पिन शेयर करें',
    noteAddedMap: 'सड़क का नोट मैप पर जुड़ गया है।',
    sathiChips: [
      { label: 'CP से India Gate रास्ता', prompt: 'Connaught Place से India Gate का सुरक्षित पैदल रास्ता दिखाओ।' },
      { label: 'सैटेलाइट + ट्रैफिक', prompt: 'मैप पर सैटेलाइट व्यू और ट्रैफिक दोनों चालू कर दो।' },
      { label: 'पास का पुलिस थाना', prompt: 'मेरे पास सबसे नज़दीक पुलिस स्टेशन दिखाओ।' },
    ],
  },
};
