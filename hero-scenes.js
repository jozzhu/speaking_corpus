/* Original offline illustrations. Each catalog theme has a curated pair of visual subjects. */
const HeroScenes = (() => {
  const motifs={
    book:'<path d="M12 35Q60 12 110 38Q160 12 208 35V164Q160 142 110 168Q60 142 12 164Z"/><path d="M110 38V168M29 57H88M29 76H88M131 57H190M131 76H190"/>',
    magazine:'<rect x="23" y="14" width="170" height="168"/><path d="M40 40H174M40 52H174M114 73H172M114 87H172M40 141H174M40 156H174"/><rect x="40" y="73" width="57" height="51"/>',
    panels:'<rect x="12" y="18" width="113" height="92" rx="12"/><rect x="138" y="18" width="70" height="48" rx="10"/><rect x="138" y="79" width="70" height="91" rx="10"/><rect x="12" y="123" width="113" height="47" rx="10"/>',
    window:'<rect x="15" y="25" width="190" height="140" rx="15"/><path d="M15 52H205M29 39H32M43 39H46M57 39H60M34 77H100M34 95H154M34 114H136M34 133H92"/>',
    terminal:'<rect x="9" y="27" width="202" height="135" rx="8"/><path d="M9 51H211M32 77L50 91L32 105M69 106H110M32 126H169"/><circle cx="26" cy="39" r="3"/>',
    branch:'<path d="M65 32V143Q65 164 88 164H151M65 101Q65 78 130 78V32"/><circle cx="65" cy="23" r="12"/><circle cx="130" cy="23" r="12"/><circle cx="163" cy="164" r="12"/>',
    skyline:'<path d="M9 173V75H45V173M52 173V32H95V173M104 173V61H149V173M158 173V14H200V173M17 91H37M62 50H86M62 70H86M115 80H139M169 34H190M169 54H190M7 175H213"/>',
    geometry:'<circle cx="63" cy="66" r="44"/><path d="M114 17L211 113H114ZM18 126H98V175H18Z"/><path d="M130 143H204M130 163H204"/>',
    blocks:'<path d="M21 45L85 14L148 45L85 77ZM21 45V110L85 144V77M148 45V110L85 144M111 117L166 88L210 111V160L166 184L111 158Z"/>',
    orbit:'<circle cx="110" cy="92" r="48"/><ellipse cx="110" cy="92" rx="100" ry="27" transform="rotate(-28 110 92)"/><circle cx="184" cy="44" r="10"/><path d="M28 14V34M18 24H38M185 145V165M175 155H195"/>',
    cloud:'<path d="M33 136C-4 136 2 84 38 83C28 21 113 8 136 59C182 27 232 91 196 126C184 142 165 138 33 136Z"/><path d="M40 159H159M69 177H186"/>',
    lens:'<circle cx="110" cy="95" r="79"/><circle cx="110" cy="95" r="57"/><ellipse cx="110" cy="95" rx="24" ry="57"/><path d="M31 95H189M52 43Q110 95 168 43M52 147Q110 95 168 147"/>',
    camera:'<path d="M17 53H62L75 32H137L151 53H204V163H17Z"/><circle cx="109" cy="106" r="42"/><circle cx="109" cy="106" r="28"/><path d="M169 69H191M34 69H48"/>',
    film:'<path d="M9 47L196 17L205 56L17 87ZM17 87H205V173H17ZM40 42L63 78M90 34L113 70M140 26L163 62M82 105L82 155L130 130Z"/>',
    record:'<rect x="10" y="22" width="117" height="151"/><circle cx="135" cy="96" r="77"/><circle cx="135" cy="96" r="58"/><circle cx="135" cy="96" r="40"/><circle cx="135" cy="96" r="18"/><path d="M28 45H77M28 59H65"/>',
    cassette:'<rect x="11" y="35" width="198" height="125" rx="14"/><rect x="29" y="51" width="162" height="55" rx="8"/><circle cx="65" cy="79" r="17"/><circle cx="155" cy="79" r="17"/><path d="M81 79H138M60 132H158L171 160H48ZM34 144H36M184 144H186"/>',
    arcade:'<path d="M47 12H170L184 111L204 137V180H15V137L36 111Z"/><rect x="55" y="33" width="108" height="73"/><path d="M39 133H179M67 127V115M136 121H142M155 121H161M68 151H151"/><path d="M85 55H135V86H85Z"/>',
    pixels:'<path d="M45 39H68V16H91V39H137V16H160V39H183V62H206V131H183V154H160V131H68V154H45V131H22V62H45ZM68 62V85H91V62ZM137 62V85H160V62Z"/>',
    sun:'<circle cx="110" cy="77" r="58"/><path d="M38 105H182M47 119H173M7 150H213M34 174L91 133M94 174L108 133M154 174L125 133M213 174L140 133"/>',
    wave:'<path d="M7 152Q54 151 70 91Q91 17 145 35Q192 47 173 85Q149 117 118 83Q134 75 146 86Q146 49 119 71Q102 91 133 116Q164 139 211 125M7 173Q71 159 101 130M32 174Q104 163 148 139M103 174Q164 156 211 151"/>',
    mountain:'<path d="M7 167L79 44L118 103L151 25L213 167ZM60 77L79 44L100 76L82 68ZM131 67L151 25L174 75L150 58Z"/><path d="M20 183H199"/>',
    trees:'<path d="M65 14L18 94H42L12 137H111L84 94H108ZM65 137V179M163 35L127 101H145L120 141H206L182 101H200ZM163 141V179M5 180H215"/>',
    leaf:'<path d="M110 177V48M110 81Q31 100 35 28Q92 15 110 81M110 126Q172 142 194 77Q130 62 110 126M110 155Q53 172 31 115Q80 99 110 155M110 49Q82 12 126 7Q151 32 110 49"/>',
    flower:'<path d="M110 108V180M110 150Q45 143 46 114Q89 111 110 150M110 169Q170 155 176 126Q129 126 110 169"/><circle cx="110" cy="68" r="21"/><path d="M89 59Q43 65 67 31Q88 7 103 47M119 48Q137 4 160 31Q187 64 131 65M129 79Q172 110 137 125Q109 131 110 90M94 85Q65 127 49 96Q40 66 89 70"/>',
    palm:'<path d="M110 182Q99 100 119 53M118 55Q51 5 17 51Q72 38 118 55M118 55Q62 60 43 114Q80 72 118 55M118 55Q179 3 211 57Q157 36 118 55M118 55Q185 61 193 115Q163 77 118 55M27 184Q99 163 192 184"/>',
    house:'<path d="M20 91L109 20L201 91M38 79V177H184V79M86 177V119H134V177M57 97H78V120H57M148 97H169V120H148M147 49V18H172V68"/>',
    lamp:'<path d="M110 176V66M69 176H151M76 16H144L173 83H47ZM47 83L23 157H197L173 83"/><path d="M83 104L72 144M139 104L150 144"/>',
    arch:'<path d="M32 180V82Q32 9 110 9Q188 9 188 82V180M52 180V84Q52 31 110 31Q168 31 168 84V180M110 10V180M32 86H188M8 180H212"/>',
    cathedral:'<path d="M18 182V56L42 11L66 56V182M154 182V56L178 11L202 56V182M66 182V72L110 29L154 72V182M89 182V139Q110 101 131 139V182M88 82H132"/><circle cx="110" cy="85" r="15"/>',
    scroll:'<path d="M44 26H173Q202 26 202 48Q202 65 181 65M44 26Q15 26 15 48Q15 65 45 65V145Q45 166 24 166H167Q190 166 190 145V49M24 166Q4 167 10 148M66 58H154M66 80H154M66 102H154M66 124H131"/>',
    quill:'<path d="M39 179Q78 85 181 13Q186 117 68 147M68 147L147 58M111 108L115 66M134 88L140 47M98 122L149 114M23 180H90"/>',
    gear:'<path d="M90 13H130L137 39L159 47L183 35L203 69L183 87V110L203 129L183 163L159 152L137 163L130 186H90L83 163L61 152L37 163L17 129L37 110V87L17 69L37 35L61 47L83 39Z"/><circle cx="110" cy="99" r="41"/><circle cx="110" cy="99" r="15"/>',
    robot:'<path d="M110 8V30M41 37H179V132H41ZM65 132V177M155 132V177M16 67H41M179 67H204M76 107H144"/><circle cx="78" cy="73" r="12"/><circle cx="143" cy="73" r="12"/><circle cx="110" cy="10" r="5"/>',
    circuit:'<path d="M65 46H155V138H65ZM83 66H137V118H83M65 65H17V25M65 96H17M65 121H31V165M155 65H198V25M155 96H210M155 121H185V165M88 46V14M128 46V14M88 138V178M128 138V178"/>',
    blueprint:'<path d="M40 52L111 15L181 52V143L111 180L40 143ZM40 52L111 89L181 52M111 89V180M15 41V155M7 41H23M7 155H23M47 185H178M47 177V191M178 177V191"/><circle cx="111" cy="109" r="79" stroke-dasharray="4 7"/>',
    chart:'<path d="M21 16V174H207M40 143L80 99L123 119L170 57L202 29"/><rect x="45" y="111" width="16" height="63"/><rect x="99" y="138" width="16" height="36"/><rect x="153" y="94" width="16" height="80"/>',
    timeline:'<path d="M52 17V176M73 39H194M73 54H155M73 91H194M73 106H170M73 143H194M73 158H148"/><circle cx="52" cy="39" r="10"/><circle cx="52" cy="91" r="10"/><circle cx="52" cy="143" r="10"/>',
    arrows:'<path d="M16 35H171L145 9M171 35L145 61M204 97H49L75 71M49 97L75 123M16 159H171L145 133M171 159L145 185"/>',
    transit:'<path d="M25 28H84Q110 28 110 57V132Q110 161 138 161H201M25 161H65Q85 161 85 133V95Q85 76 111 76H201"/><circle cx="45" cy="28" r="8"/><circle cx="110" cy="76" r="13"/><circle cx="174" cy="76" r="8"/><circle cx="162" cy="161" r="8"/>',
    fan:'<path d="M110 175L13 73L40 41L110 175L70 18L110 175V8L110 175L150 18L110 175L180 41L207 73Z"/><path d="M20 183H200M40 191H180"/>',
    star:'<path d="M110 8L132 61L188 26L162 82L211 99L162 117L188 172L132 137L110 189L88 137L32 172L58 117L9 99L58 82L32 26L88 61Z"/><circle cx="110" cy="99" r="37"/>',
    jewel:'<path d="M23 66L62 19H158L198 66L110 177ZM23 66H198M62 19L76 66L110 177L145 66L158 19M76 66L110 19L145 66"/>',
    weave:'<path d="M18 15H202V179H18ZM18 56H202M18 97H202M18 138H202M64 15V179M110 15V179M156 15V179M18 15L202 179M64 15L202 138M18 56L156 179M202 15L18 179M156 15L18 138M202 56L64 179"/>',
    rings:'<circle cx="110" cy="98" r="83"/><circle cx="110" cy="98" r="66"/><circle cx="110" cy="98" r="49"/><circle cx="110" cy="98" r="32"/><path d="M110 1V195M13 98H207M41 29L179 167M41 167L179 29"/>',
    brush:'<path d="M32 154L140 25Q159 10 173 25Q184 39 168 55L59 175ZM140 25L168 55M32 154Q-4 155 11 184Q42 200 59 175M49 135L78 163"/><path d="M110 156Q170 102 204 150Q186 192 116 179"/>',
    pencil:'<path d="M37 143L159 21L188 50L66 172L23 186ZM37 143L66 172M145 35L174 64M23 186L37 155M99 178H196"/>',
    collage:'<path d="M24 20L171 34L157 176L10 162ZM60 11L208 46L177 180L37 148"/><path d="M47 89L86 46L121 98L151 68L173 136L41 136ZM73 20L91 55M128 29L145 66"/>',
    balloon:'<path d="M24 23H196V130H112L65 173V130H24Z"/><path d="M53 50H167M53 72H143M53 94H155"/>',
    heart:'<path d="M110 174C-12 102 2 17 65 27Q95 29 110 59Q125 29 155 27C218 17 232 102 110 174Z"/>',
    cup:'<path d="M41 66H151V131Q147 174 96 174Q45 174 41 131ZM151 78H173Q206 78 194 111Q187 131 151 131M24 182H174M70 48Q49 30 76 12M108 48Q87 30 114 12"/>',
    vase:'<path d="M82 62H138L128 86Q176 120 159 167Q146 187 74 167Q57 120 92 86ZM110 62V10M110 37Q55 44 61 12Q91 5 110 37M110 52Q164 63 170 27Q132 18 110 52M83 131H151"/>',
    garden:'<path d="M10 146Q61 102 104 142Q159 183 211 142M10 160Q62 118 104 156Q159 196 211 156M10 175Q62 133 104 171"/><path d="M53 109Q38 42 88 56Q126 74 104 118ZM138 126Q120 77 163 72Q197 83 187 125Z"/>',
    sword:'<path d="M100 128V36L110 7L120 36V128M75 135H145M98 142V178H122V142M89 183H131"/><path d="M35 76L46 99L69 110L46 121L35 144L24 121L1 110L24 99ZM176 28L185 46L203 55L185 64L176 82L167 64L149 55L167 46Z"/>',
    hat:'<path d="M19 153L193 153L147 129L111 10L65 129ZM65 129Q106 144 147 129M82 76L135 92M33 169Q107 190 184 169"/><circle cx="109" cy="119" r="9"/>',
    torii:'<path d="M15 40Q110 65 205 40M26 65H194M52 56V182M168 56V182M35 96H185M101 64V96M119 64V96"/>',
    lantern:'<path d="M76 31H144M76 157H144M110 10V31M110 157V185"/><ellipse cx="110" cy="94" rx="65" ry="63"/><ellipse cx="110" cy="94" rx="32" ry="63"/><path d="M48 77H172M48 111H172M91 171V188M130 171V188"/>',
    type:'<path d="M19 29H112V57H79V169H52V57H19ZM134 85H209V108H184V169H160V108H134"/>',
    lines:'<path d="M20 84V112M30 66V130M40 47V149M50 29V167M60 17V179M70 29V167M80 47V149M90 66V130M100 84V112M120 84V112M130 66V130M140 47V149M150 29V167M160 17V179M170 29V167M180 47V149M190 66V130M200 84V112"/>',
    bag:'<path d="M45 64H175L191 180H29ZM77 76V40Q110 0 143 40V76M78 114L101 137L148 91"/>',
    frame:'<rect x="15" y="18" width="190" height="160"/><rect x="30" y="33" width="160" height="130"/><path d="M40 142L82 88L115 119L148 66L179 142ZM87 54A13 13 0 1 0 87 80A13 13 0 1 0 87 54"/>',
    ribbon:'<path d="M14 42Q100 0 195 53Q240 109 114 104Q-5 99 27 150Q94 201 208 154M30 66Q99 25 182 72M43 131Q110 169 193 136"/>',
    scrollpage:'<rect x="53" y="11" width="115" height="175" rx="13"/><path d="M88 24H132M69 51H152M69 68H152M69 85H136M69 126L92 104L114 124L138 96M101 172H120"/>',
  };
  const descriptions=`
neo-brutalist geometry blocks
editorial magazine quill
neumorphism lens panels
bento-grid panels cup
corporate-clean skyline chart
minimalist-flat geometry lines
soft-ui cloud heart
modern-gradient ribbon orbit
retro-vintage cassette lamp
macos-vibrancy window cloud
geometric-bold geometry star
masonry-flow panels frame
split-screen window arrows
full-page-scroll scrollpage arrows
timeline-vertical timeline book
card-stack collage panels
sidebar-fixed window timeline
magazine-grid magazine frame
hero-fullscreen frame sun
claymorphism blocks cloud
stripe-style ribbon chart
glassmorphism lens window
apple-style scrollpage orbit
pixel-art pixels arcade
vaporwave sun palm
y2k orbit jewel
memphis geometry pencil
art-deco fan arch
bauhaus geometry window
skeuomorphism record gear
swiss-style type panels
ghibli-style house cloud
material-design panels geometry
fluent-design ribbon window
comic-style balloon star
sketch-style pencil book
watercolor-style brush flower
f-pattern-layout magazine lines
z-pattern-layout arrows panels
holy-grail-layout arch panels
dashboard-layout chart panels
cyberpunk-neon skyline circuit
synthwave sun cassette
neo-brutalist-soft blocks heart
neo-brutalist-playful geometry balloon
art-nouveau flower arch
surrealism orbit arch
ukiyo-e-digital wave mountain
gothic cathedral jewel
outrun sun skyline
dark-academia book quill
cottagecore house flower
risograph collage sun
mecha robot gear
gothic-lolita cathedral heart
cyber-chinese lantern circuit
acid-graphics star ribbon
hand-drawn-doodle pencil balloon
swiss-poster type geometry
watercolor-art brush mountain
impressionist-oil frame brush
immersive-photo camera mountain
collage-art collage magazine
cinematic-video-hero film camera
glitch-art window lines
visual-novel book balloon
shoujo-manga heart flower
cyber-anime robot skyline
pixel-anime pixels sword
japanese-fresh flower cup
neon-samurai sword skyline
magic-circle rings star
cyber-wafuu torii circuit
steampunk gear cassette
pop-art balloon geometry
solarpunk leaf skyline
jrpg sword book
asymmetric-grid panels geometry
parallax-sections mountain arrows
warm-dashboard chart cup
neon-gradient ribbon skyline
liquid-glass lens ribbon
scandinavian lamp vase
cel-shading frame balloon
wabi-sabi vase garden
zen-garden garden mountain
sci-fi-hud circuit orbit
scrollytelling scrollpage book
kawaii-minimal heart cloud
film-noir film lamp
arcade-crt arcade pixels
frutiger-aero lens leaf
anti-design collage arrows
holographic jewel ribbon
generative-art rings geometry
particle orbit star
parallax-editorial magazine mountain
vhs-aesthetic cassette film
ink-wash mountain brush
monochrome arch geometry
terracotta vase sun
brutalist-web blocks terminal
mid-century-modern lamp geometry
constructivism geometry arrows
op-art rings lines
islamic-geometric star arch
indian-festive lantern flower
african-textile weave sun
kinetic-typography type arrows
kinetic-constructivism geometry gear
broadcast-glitch cassette lines
korean-minimal vase cup
pastel-goth cathedral cloud
maximalism jewel flower
medieval-manuscript scroll quill
graffiti-street pencil star
marble-luxury arch jewel
victorian-botanical leaf quill
cubism blocks camera
tropical-paradise palm sun
github-style branch terminal
witchcore hat book
neon-tokyo skyline lantern
paper-craft collage flower
blueprint blueprint gear
dopamine-design star heart
linear-style orbit timeline
shopify-clean bag panels
luxury-retail bag jewel
fresh-market bag leaf
data-dense chart terminal
oversized-typography type magazine
developer-terminal terminal circuit
horizontal-gallery frame arrows
latex-paper scroll chart
distill-style book chart
gallery-dark frame lamp
studio-bold type brush
warm-organic leaf vase
launch-keynote scrollpage star
luxe-lookbook magazine bag
shader-gradient ribbon lens
pastel-ui scrollpage heart
mobile-editorial scrollpage magazine
soft-utility gear panels
quantized-line-field lines frame
diffraction-foil jewel star
e-ink scrollpage book
cyanotype-atlas leaf frame
transit-wayfinding transit arrows
record-sleeve record fan`;
  const scenes=Object.fromEntries(descriptions.trim().split('\n').map(line=>{const [id,...subjects]=line.trim().split(/\s+/);return [id,subjects];}));
  const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function render(theme,speaker) {
    const subjects=scenes[theme.id]||['book','star'];
    const palette=(theme.colors?.accent||[]).filter(c=>/^#[a-f\d]{6}$/i.test(c));
    const ink=theme.tokens['--hero-ink']||'currentColor',accent=palette[0]||'var(--blue)',second=palette[1]||accent;
    return '<div class="hero-art catalog-hero-art" data-hero-theme="'+escape(theme.id)+'" data-hero-scene="'+subjects.join('-')+'" aria-hidden="true"><svg class="theme-scene curated-scene" viewBox="0 0 380 290"><ellipse cx="190" cy="259" rx="157" ry="10" fill="'+ink+'" opacity=".08"/><g class="hero-scene-backdrop" fill="none" stroke="'+second+'" stroke-width="1.5" opacity=".22"><circle cx="164" cy="135" r="118"/><path d="M23 226H348M36 28H107M36 28V99M326 55V116"/></g><g class="hero-scene-main" transform="translate(31 33)" fill="var(--surface-solid)" fill-opacity=".72" stroke="'+ink+'" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">'+motifs[subjects[0]]+'</g><g class="hero-scene-detail" transform="translate(252 24) scale(.43)" fill="'+accent+'" fill-opacity=".18" stroke="'+accent+'" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">'+motifs[subjects[1]]+'</g>'+speaker+'<text x="33" y="278" fill="'+ink+'" opacity=".65" font-size="10" letter-spacing="1.6">'+escape(theme.label||theme.name)+'</text></svg></div>';
  }
  return {render,scenes};
})();
