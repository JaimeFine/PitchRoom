const groups = [
  ['1. FC Köln|1899 Hoffenheim|Bayer Leverkusen|Bayern Munich|Borussia Dortmund|Borussia Monchengladbach|Eintracht Frankfurt|FC Augsburg|FC Schalke 04|FSV Mainz 05|Hertha Berlin|RB Leipzig|SC Freiburg|Union Berlin|VfB Stuttgart|Vfl Bochum|VfL Wolfsburg|Werder Bremen','科隆|霍芬海姆|勒沃库森|拜仁慕尼黑|多特蒙德|门兴格拉德巴赫|法兰克福|奥格斯堡|沙尔克04|美因茨|柏林赫塔|莱比锡|弗赖堡|柏林联合|斯图加特|波鸿|沃尔夫斯堡|云达不莱梅'],
  ['Ajaccio|Angers|Auxerre|Clermont Foot|Estac Troyes|Lens|Lille|Lorient|Lyon|Marseille|Monaco|Montpellier|Nantes|Nice|Paris Saint Germain|Reims|Rennes|Stade Brestois 29|Strasbourg','阿雅克肖|昂热|欧塞尔|克莱蒙|特鲁瓦|朗斯|里尔|洛里昂|里昂|马赛|摩纳哥|蒙彼利埃|南特|尼斯|巴黎圣日耳曼|兰斯|雷恩|布雷斯特|斯特拉斯堡'],
  ['Almeria|Athletic Club|Atletico Madrid|Barcelona|Cadiz|Celta Vigo|Elche|Espanyol|Getafe|Girona|Mallorca|Osasuna|Rayo Vallecano|Real Betis|Real Madrid|Real Sociedad|Sevilla|Valencia|Valladolid|Villarreal|Atlético Madrid|Eibar|Málaga|RC Deportivo La Coruña|Sporting Gijón|Granada|Las Palmas|Levante UD','阿尔梅里亚|毕尔巴鄂竞技|马德里竞技|巴塞罗那|加的斯|塞尔塔|埃尔切|西班牙人|赫塔费|吉罗纳|马略卡|奥萨苏纳|巴列卡诺|皇家贝蒂斯|皇家马德里|皇家社会|塞维利亚|瓦伦西亚|巴拉多利德|比利亚雷亚尔|马德里竞技|埃瓦尔|马拉加|拉科鲁尼亚|希洪竞技|格拉纳达|拉斯帕尔马斯|莱万特'],
  ['AC Milan|AS Roma|Atalanta|Bologna|Cremonese|Empoli|Fiorentina|Hellas Verona|Inter|Juventus|Lazio|Lecce|Monza|Napoli|Salernitana|Sampdoria|Sassuolo|Spezia|Torino|Udinese','AC米兰|罗马|亚特兰大|博洛尼亚|克雷莫纳|恩波利|佛罗伦萨|维罗纳|国际米兰|尤文图斯|拉齐奥|莱切|蒙扎|那不勒斯|萨勒尼塔纳|桑普多利亚|森索罗|斯佩齐亚|都灵|乌迪内斯'],
  ['Arsenal|Aston Villa|Bournemouth|Brentford|Brighton|Chelsea|Crystal Palace|Everton|Fulham|Leicester|Liverpool|Manchester City|Manchester United|Newcastle|Nottingham Forest|Southampton|Tottenham|West Ham|Wolves','阿森纳|阿斯顿维拉|伯恩茅斯|布伦特福德|布莱顿|切尔西|水晶宫|埃弗顿|富勒姆|莱斯特城|利物浦|曼城|曼联|纽卡斯尔联|诺丁汉森林|南安普敦|托特纳姆热刺|西汉姆联|狼队'],
  ['Japan|Spain|England|Iran|Belgium|Morocco|Croatia|Argentina|France','日本|西班牙|英格兰|伊朗|比利时|摩洛哥|克罗地亚|阿根廷|法国'],
]
const names = new Map(groups.flatMap(([src, dst]) => {
  const translations = dst!.split('|')
  return src!.split('|').map((name, i) => [name, translations[i]!] as const)
}))
export const cn = (team: string) => names.get(team) ?? team
export const cnMatch = (label: string) => label.split(' vs ').map(cn).join(' vs ')
