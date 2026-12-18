alter table public.news_posts
  add column if not exists title_ru text,
  add column if not exists description_ru text;

-- Translate the existing Romanian articles while retaining their original rows and images.
update public.news_posts as post
set title_ru = translation.title_ru, description_ru = translation.description_ru
from (values
  ('Cumperi mai scump prin agenție? Am analizat 17.000 de anunțuri', '72352811779fe8f271d8278a994ff1b1', 'Дороже ли покупать квартиру через агентство? Мы проанализировали 17 000 объявлений', '
<p>АНАЛИЗ CATDAI  •  16 ДЕКАБРЯ 2026</p>
<p>Более 3 месяцев наблюдений за рынком недвижимости Кишинёва. Что данные CatDai говорят о ценах агентств и частных лиц.</p>
<p>В Кишинёве две квартиры с одинаковым количеством комнат могут сильно различаться по цене даже в одном районе. Важны площадь, тип дома и состояние ремонта. Просят ли агентства за сопоставимое жильё больше, чем частные лица?</p>
<p>Чтобы ответить на этот вопрос, мы проанализировали <strong>16 971 объявление о продаже</strong>, которое CatDai впервые зафиксировал в период с <strong>1 сентября по 16 декабря 2026 года</strong>. Мы сравнили цены предложения за квадратный метр сначала по всей выборке, затем в группах похожих квартир.</p><div>
<div><strong>16 971</strong><span>Объявлений после фильтрации</span></div>
<div><strong>+10,4%</strong><span>Разница без корректировки</span></div>
<div><strong>+2,3%</strong><span>У сопоставимых квартир</span></div>
</div>
<h2>1. Насколько велика разница в цене?</h2>
<figure>


<img alt="В целом агентства просили на 10,4% больше за квадратный метр, а за сопоставимые квартиры - на 2,3% больше." src="/news/chisinau-preturi-2026/01-diferenta-pret.png" />

<figcaption><a href="/news/chisinau-preturi-2026/01-diferenta-pret.png" rel="noreferrer noopener" target="_blank">Скачать график PNG</a></figcaption>
</figure>
<div class="cd-table cd-table-w32">
<table role="table" aria-label="Проанализированные объявления и медианные цены">
<thead role="rowgroup">
<tr role="row">
<th scope="col" role="columnheader">Продавец</th>
<th scope="col" role="columnheader">Медианная цена предложения</th>
<th scope="col" role="columnheader">Доля<span class="cd-cell-note">в выборке</span></th>
<th scope="col" role="columnheader">Объявления<span class="cd-cell-note">после фильтрации</span></th>
</tr>
</thead>
<tbody role="rowgroup">
<tr role="row">
<th scope="row" role="rowheader">Частные лица</th>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Медианная цена предложения</span><span class="cd-value">1 894 €/м²</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Доля (в выборке)</span><span class="cd-value">15,7%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (после фильтрации)</span><span class="cd-value">2 672</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Агентства</th>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Медианная цена предложения</span><span class="cd-value">2 091 €/м²</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Доля (в выборке)</span><span class="cd-value">84,3%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (после фильтрации)</span><span class="cd-value">14 299</span></td>
</tr>
</tbody>
</table>
</div>
<p>Для квартиры площадью 60 м² разница без корректировки примерно в <strong>196 €/м²</strong> составила бы около <strong>11 800 €</strong>. В <strong>96 группах сопоставимых квартир</strong> средневзвешенная разница составила примерно <strong>32 €/м²</strong>, то есть около <strong>1 900 €</strong> при той же площади.</p>
<h2>2. В каких районах разница самая большая?</h2>
<p>Из пяти зон, названия которых совпадают с названиями секторов города, район <strong>Чеканы</strong> показал наибольшую разницу без корректировки - <strong>12,0%</strong>. Для сопоставимых квартир в районе <strong>Буюканы</strong> разница была наибольшей - <strong>8,8%</strong>, а в районе <strong>Рышкановка</strong> агентства просили на <strong>4,8% меньше</strong>, чем частные лица.</p>
<figure><img alt="Разница цен без корректировки и после неё в девяти районах Кишинёва" src="/news/chisinau-preturi-2026-zone.png" /></figure>
<div class="cd-table cd-table-w17">
<table role="table" aria-label="Цены и разница по районам">
<thead role="rowgroup">
<tr role="row">
<th scope="col" role="columnheader">Район</th>
<th scope="col" role="columnheader">Частные лица<span class="cd-cell-note">€/м²</span></th>
<th scope="col" role="columnheader">Агентства<span class="cd-cell-note">€/м²</span></th>
<th scope="col" role="columnheader">Разница без корректировки</th>
<th scope="col" role="columnheader">Сопоставимые квартиры<span class="cd-cell-note">Скорректированная разница</span></th>
<th scope="col" role="columnheader">Объявления<span class="cd-cell-note">Частные лица / агентства</span></th>
</tr>
</thead>
<tbody role="rowgroup">
<tr role="row">
<th scope="row" role="rowheader">Ботаника</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица, €/м²</span><span class="cd-value">1 817</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства, €/м²</span><span class="cd-value">1 963</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Разница без корректировки</span><span class="cd-value">+8,0%</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Скорректированная разница</span><span class="cd-value">+2,6%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (частные лица / агентства)</span><span class="cd-value">686 / 3 895</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Буюканы</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица, €/м²</span><span class="cd-value">1 997</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства, €/м²</span><span class="cd-value">2 155</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Разница без корректировки</span><span class="cd-value">+7,9%</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Скорректированная разница</span><span class="cd-value">+8,8%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (частные лица / агентства)</span><span class="cd-value">414 / 2 253</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Центр</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица, €/м²</span><span class="cd-value">2 300</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства, €/м²</span><span class="cd-value">2 309</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Разница без корректировки</span><span class="cd-value">+0,4%</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Скорректированная разница</span><span class="cd-value">+3,4%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (частные лица / агентства)</span><span class="cd-value">319 / 1 681</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Чеканы</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица, €/м²</span><span class="cd-value">1 922</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства, €/м²</span><span class="cd-value">2 153</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Разница без корректировки</span><span class="cd-value">+12,0%</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Скорректированная разница</span><span class="cd-value">+1,5%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (частные лица / агентства)</span><span class="cd-value">453 / 2 827</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Рышкановка</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица, €/м²</span><span class="cd-value">1 912</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства, €/м²</span><span class="cd-value">2 063</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Разница без корректировки</span><span class="cd-value">+7,9%</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Скорректированная разница</span><span class="cd-value">−4,8%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (частные лица / агентства)</span><span class="cd-value">398 / 1 780</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Телецентр</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица, €/м²</span><span class="cd-value">1 818</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства, €/м²</span><span class="cd-value">2 114</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Разница без корректировки</span><span class="cd-value">+16,3%</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Скорректированная разница</span><span class="cd-value">+1,4%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (частные лица / агентства)</span><span class="cd-value">140 / 1 115</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Почта Веке</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица, €/м²</span><span class="cd-value">1 597</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства, €/м²</span><span class="cd-value">1 818</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Разница без корректировки</span><span class="cd-value">+13,8%</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Скорректированная разница</span><span class="cd-value">−1,0%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (частные лица / агентства)</span><span class="cd-value">179 / 518</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Скулянка</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица, €/м²</span><span class="cd-value">2 151</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства, €/м²</span><span class="cd-value">2 120</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Разница без корректировки</span><span class="cd-value">−1,4%</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Скорректированная разница</span><span class="cd-value">—</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (частные лица / агентства)</span><span class="cd-value">53 / 155</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Аэропорт</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица, €/м²</span><span class="cd-value">1 696</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства, €/м²</span><span class="cd-value">2 118</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Разница без корректировки</span><span class="cd-value">+24,9%</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Скорректированная разница</span><span class="cd-value">—</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (частные лица / агентства)</span><span class="cd-value">30 / 75</span></td>
</tr>
</tbody>
</table>
</div>
<p>Мы сохранили названия районов, указанных в объявлениях. В районе Аэропорт разница без корректировки рассчитана всего по 30 объявлениям от частных лиц. Скорректированная разница рассчитана по двум группам в Телецентре и четырём в районе Почта Веке. Знак «—» означает, что ни в одной группе не оказалось достаточно объявлений обеих категорий.</p>
<h3>Разница в зависимости от количества комнат и типа дома</h3>
<div class="cd-table cd-table-w26">
<table role="table" aria-label="Цены по количеству комнат и типу дома">
<thead role="rowgroup">
<tr role="row">
<th scope="col" role="columnheader">Тип жилья</th>
<th scope="col" role="columnheader">Частные лица<span class="cd-cell-note">€/м²</span></th>
<th scope="col" role="columnheader">Агентства<span class="cd-cell-note">€/м²</span></th>
<th scope="col" role="columnheader">Разница без корректировки</th>
<th scope="col" role="columnheader">Объявления<span class="cd-cell-note">Частные лица / агентства</span></th>
</tr>
</thead>
<tbody role="rowgroup">
<tr role="row">
<th scope="row" role="rowheader">1 комната</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица, €/м²</span><span class="cd-value">1 994</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства, €/м²</span><span class="cd-value">2 186</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Разница без корректировки</span><span class="cd-value">+9,6%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (частные лица / агентства)</span><span class="cd-value">979 / 4 982</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">2 комнаты</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица, €/м²</span><span class="cd-value">1 909</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства, €/м²</span><span class="cd-value">2 116</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Разница без корректировки</span><span class="cd-value">+10,9%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (частные лица / агентства)</span><span class="cd-value">1 165 / 6 637</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">3 комнаты</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица, €/м²</span><span class="cd-value">1 732</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства, €/м²</span><span class="cd-value">1 834</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Разница без корректировки</span><span class="cd-value">+5,9%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (частные лица / агентства)</span><span class="cd-value">477 / 2 475</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">4 комнаты</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица, €/м²</span><span class="cd-value">1 457</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства, €/м²</span><span class="cd-value">1 464</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Разница без корректировки</span><span class="cd-value">+0,4%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (частные лица / агентства)</span><span class="cd-value">43 / 184</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">5 комнат</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица, €/м²</span><span class="cd-value">1 296</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства, €/м²</span><span class="cd-value">1 360</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Разница без корректировки</span><span class="cd-value">+4,9%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (частные лица / агентства)</span><span class="cd-value">8 / 21</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Новостройки</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица, €/м²</span><span class="cd-value">2 133</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства, €/м²</span><span class="cd-value">2 300</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Разница без корректировки</span><span class="cd-value">+7,8%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (частные лица / агентства)</span><span class="cd-value">1 379 / 7 823</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Вторичный жилой фонд</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица, €/м²</span><span class="cd-value">1 763</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства, €/м²</span><span class="cd-value">1 916</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Разница без корректировки</span><span class="cd-value">+8,7%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (частные лица / агентства)</span><span class="cd-value">1 293 / 6 476</span></td>
</tr>
</tbody>
</table>
</div>
<p>Двухкомнатные квартиры показали наибольшую разницу без корректировки среди категорий по количеству комнат. По квартирам с четырьмя или пятью комнатами объявлений было меньше.</p>
<h2>3. Как менялась разница с сентября по декабрь?</h2>
<figure>


<img alt="Медианные цены предложения за квадратный метр по месяцу первого наблюдения. Декабрь включает первые 16 дней." src="/news/chisinau-preturi-2026/03-evolutie.png" />

<figcaption><a href="/news/chisinau-preturi-2026/03-evolutie.png" rel="noreferrer noopener" target="_blank">Скачать график PNG</a></figcaption>
</figure>
<div class="cd-table cd-table-w24">
<table role="table" aria-label="Цены по месяцу первого наблюдения">
<thead role="rowgroup">
<tr role="row">
<th scope="col" role="columnheader">Месяц первого наблюдения</th>
<th scope="col" role="columnheader">Частные лица<span class="cd-cell-note">€/м²</span></th>
<th scope="col" role="columnheader">Агентства<span class="cd-cell-note">€/м²</span></th>
<th scope="col" role="columnheader">Разница без корректировки</th>
<th scope="col" role="columnheader">Объявления<span class="cd-cell-note">Частные лица / агентства</span></th>
</tr>
</thead>
<tbody role="rowgroup">
<tr role="row">
<th scope="row" role="rowheader">Сентябрь</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица, €/м²</span><span class="cd-value">1 850</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства, €/м²</span><span class="cd-value">2 021</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Разница без корректировки</span><span class="cd-value">+9,2%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (частные лица / агентства)</span><span class="cd-value">853 / 4 272</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Октябрь</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица, €/м²</span><span class="cd-value">1 879</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства, €/м²</span><span class="cd-value">2 106</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Разница без корректировки</span><span class="cd-value">+12,1%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (частные лица / агентства)</span><span class="cd-value">713 / 3 942</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Ноябрь</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица, €/м²</span><span class="cd-value">1 932</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства, €/м²</span><span class="cd-value">2 112</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Разница без корректировки</span><span class="cd-value">+9,3%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (частные лица / агентства)</span><span class="cd-value">701 / 3 925</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">1–16 декабря</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица, €/м²</span><span class="cd-value">1 989</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства, €/м²</span><span class="cd-value">2 153</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Разница без корректировки</span><span class="cd-value">+8,2%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Объявления (частные лица / агентства)</span><span class="cd-value">405 / 2 160</span></td>
</tr>
</tbody>
</table>
</div>
<p>Мы сгруппировали объявления по месяцу, в котором CatDai впервые их зафиксировал, и использовали последнюю зарегистрированную цену каждого объявления. Разница была наибольшей в октябрьской группе. По декабрю данные охватывают только первые 16 дней.</p>
<h2>4. Одна квартира, две цены</h2>
<p>Мы нашли <strong>40 пар объявлений</strong>, которые могли относиться к одной и той же квартире. Совпадали адрес дома, характеристики жилья и день наблюдения последней цены. В <strong>33 парах</strong> оба объявления числились активными. Мы проверили фотографии всех <strong>шести</strong> активных пар с разницей не менее <strong>1 000 €</strong> и ещё <strong>двух</strong> с одинаковыми ценами. Детали на фотографиях интерьеров указывают на <strong>восемь квартир</strong>, выставленных на продажу и агентством, и частным лицом.</p>
<figure>


<img alt="За одну и ту же квартиру агентство просило на 18 000 € меньше в районе Почта Веке и на 1 100 € больше на Рышкановке." src="/news/chisinau-preturi-2026/04-acelasi-apartament.png" />

<figcaption><a href="/news/chisinau-preturi-2026/04-acelasi-apartament.png" rel="noreferrer noopener" target="_blank">Скачать график PNG</a></figcaption>
</figure>
<div class="cd-table cd-table-w36">
<table role="table" aria-label="Цены предложения одной и той же квартиры">
<thead role="rowgroup">
<tr role="row">
<th scope="col" role="columnheader">Квартира</th>
<th scope="col" role="columnheader">Частное лицо</th>
<th scope="col" role="columnheader">Агентство</th>
<th scope="col" role="columnheader">Разница<span class="cd-cell-note">агентство относительно частного лица</span></th>
</tr>
</thead>
<tbody role="rowgroup">
<tr role="row">
<th scope="row" role="rowheader">Почта Веке<span class="cd-cell-note">3 комнаты · 98 м²</span></th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частное лицо</span><span class="cd-value">218 000 €</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентство</span><span class="cd-value">200 000 €</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Разница (агентство относительно частного лица)</span><span class="cd-value">−18 000 €</span><span class="cd-cell-note">(−8,3%)</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Скулянка<span class="cd-cell-note">1 комната · 50 м²</span></th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частное лицо</span><span class="cd-value">149 500 €</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентство</span><span class="cd-value">144 900 €</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Разница (агентство относительно частного лица)</span><span class="cd-value">−4 600 €</span><span class="cd-cell-note">(−3,1%)</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Центр<span class="cd-cell-note">2 комнаты · 65 м²</span></th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частное лицо</span><span class="cd-value">145 999 €</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентство</span><span class="cd-value">142 900 €</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Разница (агентство относительно частного лица)</span><span class="cd-value">−3 099 €</span><span class="cd-cell-note">(−2,1%)</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Чеканы<span class="cd-cell-note">1 комната · 50 м²</span></th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частное лицо</span><span class="cd-value">125 000 €</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентство</span><span class="cd-value">123 900 €</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Разница (агентство относительно частного лица)</span><span class="cd-value">−1 100 €</span><span class="cd-cell-note">(−0,9%)</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Ботаника<span class="cd-cell-note">3 комнаты · 59 м²</span></th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частное лицо</span><span class="cd-value">90 000 €</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентство</span><span class="cd-value">90 000 €</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Разница (агентство относительно частного лица)</span><span class="cd-value">0 €</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Буюканы<span class="cd-cell-note">2 комнаты · 73 м²</span></th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частное лицо</span><span class="cd-value">204 900 €</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентство</span><span class="cd-value">204 900 €</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Разница (агентство относительно частного лица)</span><span class="cd-value">0 €</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Буюканы<span class="cd-cell-note">2 комнаты · 45 м²</span></th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частное лицо</span><span class="cd-value">88 900 €</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентство</span><span class="cd-value">89 900 €</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Разница (агентство относительно частного лица)</span><span class="cd-value">+1 000 €</span><span class="cd-cell-note">(+1,1%)</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Рышкановка<span class="cd-cell-note">2 комнаты · 47 м²</span></th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частное лицо</span><span class="cd-value">75 900 €</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентство</span><span class="cd-value">77 000 €</span></td>
<td role="cell" class="cd-key-value"><span class="cd-mobile-label" aria-hidden="true">Разница (агентство относительно частного лица)</span><span class="cd-value">+1 100 €</span><span class="cd-cell-note">(+1,4%)</span></td>
</tr>
</tbody>
</table>
</div>
<p>В восьми проверенных парах агентство просило больше в <strong>двух случаях (25%)</strong>, меньше - в <strong>четырёх</strong> и ту же сумму - в <strong>двух</strong>. Медианная разница составила <strong>−550 € (−0,4%)</strong>. Наибольший разрыв составил <strong>18 000 €</strong> в районе Почта Веке. Доля 25% относится только к этим парам, отобранным по большой разнице или одинаковым ценам.</p>
<p>На Рышкановке первая цена, зафиксированная CatDai, составляла 77 000 € в обоих объявлениях. К 16 декабря частное лицо просило 75 900 €, а цена агентства по-прежнему составляла 77 000 €.</p>
<p>Для квартиры площадью 45 м² на Буюканах CatDai проверил <strong>три цены</strong> в один день. Помимо предложений за 88 900 € и 89 900 € из таблицы, другое агентство просило <strong>91 900 €</strong>. Разница между самым дешёвым и самым дорогим предложением составила <strong>3 000 €</strong>.</p>
<h2>5. Кто чаще снижает цены?</h2>
<p>Мы сравнили объявления, которые оставались активными и имели пригодную для анализа историю цен за первые 30 дней наблюдения. В <strong>36,4%</strong> объявлений частных лиц и в <strong>19,6%</strong> объявлений агентств цена опустилась ниже первоначально зафиксированной суммы.</p>
<figure>


<img alt="В первые 30 дней цена снизилась в 64 из 176 объявлений частных лиц и в 486 из 2 478 объявлений агентств, то есть в 36,4% и 19,6%." src="/news/chisinau-preturi-2026/05-reduceri.png" />

<figcaption><a href="/news/chisinau-preturi-2026/05-reduceri.png" rel="noreferrer noopener" target="_blank">Скачать график PNG</a></figcaption>
</figure>
<div class="cd-table cd-table-w52">
<table role="table" aria-label="Наблюдаемая продолжительность и снижение цен">
<thead role="rowgroup">
<tr role="row">
<th scope="col" role="columnheader">Показатель</th>
<th scope="col" role="columnheader">Частные лица</th>
<th scope="col" role="columnheader">Агентства</th>
</tr>
</thead>
<tbody role="rowgroup">
<tr role="row">
<th scope="row" role="rowheader">Медианная наблюдаемая продолжительность, все объявления выборки</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица</span><span class="cd-value">17 дней</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства</span><span class="cd-value">27 дней</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Медианная наблюдаемая продолжительность, только объявления, ставшие неактивными</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица</span><span class="cd-value">15 дней</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства</span><span class="cd-value">25 дней</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Активные объявления с пригодной историей цен за первые 30 дней</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица</span><span class="cd-value">176</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства</span><span class="cd-value">2 478</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Объявления, цена которых опустилась ниже первоначальной в первые 30 дней</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица</span><span class="cd-value">64</span><span class="cd-cell-note">(36,4%)</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства</span><span class="cd-value">486</span><span class="cd-cell-note">(19,6%)</span></td>
</tr>
<tr role="row">
<th scope="row" role="rowheader">Медианное снижение от первой до минимальной цены в этих случаях</th>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Частные лица</span><span class="cd-value">3,4%</span></td>
<td role="cell"><span class="cd-mobile-label" aria-hidden="true">Агентства</span><span class="cd-value">2,9%</span></td>
</tr>
</tbody>
</table>
</div>
<p>После деактивации объявления его история цен обычно удаляется. Продолжительность в таблице измеряется от первого до последнего дня, когда CatDai наблюдал объявление. Для предложений, которые ещё активны, этот срок может увеличиться.</p>
<h2>6. Что эти данные означают для покупателей?</h2>
<p>Если вы видите одну и ту же квартиру несколько раз, сравните даты, когда вы нашли каждое предложение, уточните, что входит в цену, и подтвердите с продавцом актуальную цену на момент просмотра. Для нового предложения начните с квартир в том же районе, с близкой площадью и состоянием ремонта.</p>
<p><strong>Анализ оценивает цены, указанные в объявлениях.</strong> Фактические суммы сделок и комиссии в данных отсутствуют. Чтобы узнать размер комиссии, запросите условия посредничества непосредственно у агентства.</p>
<h2>7. Методология анализа</h2>
<ul>
<li><strong>Данные и период.</strong> Анализ включает 16 971 онлайн-объявление о продаже квартир в Кишинёве, впервые зафиксированное с 1 сентября по 16 декабря 2026 года. Дата публикации отсутствовала в записях.</li>
<li><strong>Категории и фильтры.</strong> Мы сравнили объявления с отметками «Агентство» и «Частное лицо». Отметка «Частное лицо» отражает заявленный статус.</li>
<li><strong>Вероятные дубликаты.</strong> В каждой категории мы сохранили объявление, наблюдавшееся последним, из каждой группы вероятных дубликатов. Квартира, которую рекламировали обе категории, могла учитываться по одному разу в каждой.</li>
<li><strong>Цена и сопоставимость.</strong> Мы разделили последнюю цену предложения на указанную площадь. Разница без корректировки сравнивает медианы двух категорий. Для скорректированной разницы мы сгруппировали квартиры по району, количеству комнат, типу дома, заявленному состоянию ремонта и интервалам площади в 10 м².</li>
<li><strong>Проверка одной и той же квартиры.</strong> Мы сопоставили объявления по адресу и характеристикам, проверили интерьеры на общедоступных фотографиях и сравнили цены за один день. Для проверки выбрали пары с большой разницей или одинаковыми ценами.</li>
<li><strong>Снижение цен.</strong> Для объявлений, остававшихся активными на момент выгрузки, наблюдавшихся не менее 30 дней и имевших пригодную историю цен, мы сравнили первую зафиксированную цену с минимальной за первые 30 дней.</li>
</ul>
<h3>Техническое примечание</h3>
<p><strong>Данные и фильтры.</strong> Из 22 285 объявлений мы исключили 3 316 объявлений застройщиков, банков или без категории, 331 объявление с отметкой «Частное лицо» от аккаунтов с признаками коммерческой деятельности, 17 объявлений в других валютах и 92 за пределами диапазонов 15–350 м², 10 000–1 500 000 € и 400–7 500 €/м². Мы использовали местное время первого и последнего наблюдения. Первая цена должна была появиться в истории не позднее чем через 24 часа после первого наблюдения.</p>
<p><strong>Дубликаты и пары.</strong> При сопоставлении учитывались адрес дома, площадь, количество комнат, этаж, этажность и тип дома. Для разных аккаунтов также должны были совпадать ремонт, количество санузлов и балконов. Для одного аккаунта некоторые из этих трёх характеристик могли отсутствовать в обоих объявлениях, если хотя бы одна была заполнена и все доступные значения совпадали. Мы исключили 1 558 вероятных дубликатов из групп с промежутками не более 30 дней между периодами наблюдения. Пары из разных категорий принадлежали разным аккаунтам с пересекающимися периодами наблюдения. Цены в таблице приведены по состоянию на 16 декабря 2026 года.</p>
<p><strong>Скорректированное сравнение.</strong> В каждой из 96 групп было не менее пяти объявлений каждой категории, всего 920 от частных лиц и 6 525 от агентств. Мы взвесили разницу между медианами по числу объявлений в меньшей категории каждой группы. Скорректированная разница составила <strong>2,6%</strong> при интервалах площади в 5 м² и <strong>1,3%</strong> при интервалах в 10 м² и минимуме восемь объявлений каждой категории. После исключения групп с возможными совпадениями между категориями разница составила <strong>12,0%</strong> без корректировки и <strong>1,9%</strong> после корректировки.</p>
<p><strong>История снижения цен.</strong> Мы учитывали истории цен в евро с правдоподобными значениями и последней ценой, совпадавшей с указанной в базе CatDai.</p>
<p><em>Статистика получена из базы объявлений CatDai. Данные выгружены 16 декабря 2026 года. Проценты рассчитаны до округления денежных сумм.</em></p>
<p>Если вы нашли интересующую вас квартиру, сравните цену предложения с рынком с помощью <a href="https://catdai.md/ru/estimeaza" rel="noreferrer noopener" target="_blank">оценки CatDai</a>. Чтобы получить данные об объекте недвижимости, воспользуйтесь поиском по адресу или кадастровому номеру в <a href="https://catdai.md/ru/cadastru" rel="noreferrer noopener" target="_blank">CatDai Кадастр</a>.</p>


<h2>Кратко</h2>
<p>В проанализированных объявлениях агентства просили на <strong>10,4% больше за квадратный метр</strong>, чем частные лица. У похожих квартир разница снижалась до <strong>2,3%</strong>.</p>
<p>Одна и та же квартира может стоить по-разному в нескольких объявлениях. Сравнивайте предложения и уточняйте, что входит в цену, до просмотра.</p>
'),
  ('Cum folosești datele cadastrale înainte de cumpărare', 'dc49047ecbfc48ccfe19403e6c977bbf', 'Как использовать кадастровые данные перед покупкой квартиры', '<p>Перед покупкой квартиры кадастровые данные помогают проверить, насколько достоверна информация в объявлении и на какие признаки стоит обратить особое внимание.</p><p>Например, вы можете проверить:</p><ul><li><p><strong>Площадь и этаж</strong> - соответствуют ли официальные данные тому, что указано в объявлении.</p></li><li><p><strong>Год постройки и материал стен</strong> - это поможет лучше понять, к какому типу относится дом и насколько он старый.</p></li><li><p><strong>Состояние дома</strong> - если указано «<strong>Неудовлетворительное</strong>», стоит внимательнее проверить подъезд, крышу, подвал и состояние обслуживания дома.</p></li><li><p><strong>Коммунальные услуги</strong> - указано ли наличие водоснабжения, канализации, газа и электричества.</p></li><li><p><strong>Вид объекта и назначение</strong> - убедитесь, что объект является жилым и зарегистрирован как квартира, а не как помещение другого типа.</p></li><li><p><strong>Тип собственности</strong> - если указано «частная долевая собственность», важно проверить, кто является собственником и кто должен подписывать документы.</p></li><li><p><strong>Другие вещные права, отметки и запреты</strong> - если здесь есть записи, их необходимо уточнить до сделки. Отсутствие записей - хороший знак, однако документы всё равно следует проверить у нотариуса.</p></li><li><p><strong>Оценочная стоимость по кадастру</strong> - она отличается от рыночной цены, но может служить дополнительным ориентиром.</p></li></ul><p>Покупателю эти данные помогают не полагаться только на фотографии и описание объявления.<br />Продавцу они помогают подготовить достоверную информацию перед публикацией.<br />При аренде они могут подтвердить важные сведения о жилье и доме.</p><p>На CatDai можно искать по адресу или кадастровому номеру и быстро просматривать доступные данные из официальных источников.<br /><a target="_blank" rel="noreferrer noopener" href="https://catdai.md/ru/cadastru">https://catdai.md/ru/cadastru</a></p><p>Проверяйте информацию перед покупкой, продажей или переговорами о цене.</p>'),
  ('Ce faci cu contractul de chirie la încheiere, prelungire sau reziliere?', '3313de2d0bb7ca3ce2184b9cd71aabd4', 'Что делать с договором аренды при заключении, продлении или расторжении?', '<h2><strong>Что делать при заключении, продлении или расторжении договора?</strong></h2><p><strong><u>Если договор расторгается досрочно</u></strong><br /><em>Пример: договор действует до 31 декабря 2026 года, но арендатор выезжает 10 августа 2026 года.</em></p><ol><li><p><strong>Составьте соглашение о расторжении</strong></p><ul><li><p>в простой письменной форме;</p></li><li><p>подписанное вами и арендатором;</p></li><li><p>укажите точную дату окончания аренды.</p></li></ul></li><li><p>Откройте ту же страницу, что и при регистрации заявления. Шаги описаны выше.<br />Выберите «Создать» (Creare) → тип «Расторжение» (Reziliere).<br /></p><img src="https://dmobbyzdlhjruqqsgffp.supabase.co/storage/v1/object/public/img/1780642233047-f0140483ba5c-reziliere-cerere.catdai.md.png" data-size="medium" data-align="left" /></li></ol><ol start="3"><li><p>Отправьте заполненное заявление</p></li></ol><p></p><p><strong><u>Если срок договора истёк и он не продлевается</u></strong><br /><br />1. <strong>Проверьте в личном кабинете ГНС</strong>, чтобы налоговое обязательство после даты окончания срока больше не начислялось.<br />Как правило, если в зарегистрированном договоре была указана дата окончания, налоговая служба должна начислять налог только до этой даты. Согласно ГНС, налоговое обязательство рассчитывается исходя из ежемесячной суммы договора и оплачивается ежемесячно до 25-го числа.<br /><br /><strong><u>Если срок договора истёк и он продлевается</u></strong><br />Заключите <strong>дополнительное соглашение</strong> к договору или подпишите новый договор.<br /><br />В случае дополнительного <strong>соглашения</strong>:<br />1. В новом документе укажите:<br />- номер и дату прежнего договора<br />- новый срок<br />- ежемесячную арендную плату<br />- дату, с которой аренда продолжается.<br />2. Документ подписывают обе стороны.</p><p>3. Войдите в личный кабинет ГНС<br />Подайте заявление об изменении или продлении либо зарегистрируйте соответствующий документ по договору.</p><p>4. Прикрепите дополнительное соглашение.</p><p>5. Подпишите его электронной подписью и отправьте.</p><p>Продолжайте платить ежемесячно до <strong>25</strong>-го числа.<br /><br />В случае заключения <strong>нового договора</strong>:<br />Выполните те же шаги, что и при первоначальной регистрации, см. <a target="_blank" rel="noreferrer noopener" href="https://catdai.md/ru/noutati/cum-achiti-impozitul-de-7-pentru-chiria-unui-apartament">здесь</a>.</p><p></p><p>Узнайте, за сколько можно сдать вашу квартиру и каким будет доход после уплаты налогов. <a target="_blank" rel="noreferrer noopener" href="https://catdai.md/ru/calculator">Рассчитайте здесь</a>.<br /></p><p></p>'),
  ('Cum achiți impozitul de 7% pentru chiria unui apartament?', 'e0a9a1f4f39c2a599a27ee64c423efc6', 'Как заплатить налог 7% при сдаче квартиры в аренду?', '<p>Как заплатить налог 7% при сдаче квартиры в аренду в Молдове?<br />Официальная ставка налога при сдаче недвижимости в аренду физическими лицами составляет 7%.<br /><em>(Налоговый кодекс Республики Молдова № 1163/1997, ст. 90¹ ч. (3⁴))</em></p><h3>Этап 1. Подготовьте всё необходимое</h3><ol><li><p><strong>Получите электронную подпись </strong><br />Один из вариантов: <strong>мобильная подпись</strong> Orange/Moldcell или <strong>удостоверение личности</strong> <a target="_blank" rel="noreferrer noopener" href="https://www.asp.gov.md/ro/media/2025-03-26">нового образца</a> или <a target="_blank" rel="noreferrer noopener" href="https://evosign.gov.md/">EVOSig</a></p></li><li><p><strong>Составьте договор аренды</strong><br />Простой договор между вами и арендатором должен содержать как минимум:</p><ul><li><p>данные собственника и арендатора</p></li><li><p>адрес квартиры</p></li><li><p>срок аренды</p></li><li><p>ежемесячную сумму</p></li><li><p>валюту</p></li><li><p>дату подписания</p></li><li><p>подписи</p></li></ul></li></ol><h3>Этап 2. Зарегистрируйте договор</h3><ol><li><p><strong>Войдите в личный кабинет ГНС</strong><br />Перейдите на <a target="_blank" rel="noreferrer noopener" href="http://sfs.md">sfs.md</a> → Личный кабинет налогоплательщика → Вход через MPass или электронную подпись.<br /></p></li><li><p><strong>Откройте «Услуги» (Servicii) → «Электронное заявление» (e-Cerere)</strong></p></li></ol><img src="https://dmobbyzdlhjruqqsgffp.supabase.co/storage/v1/object/public/img/1780642170037-ae5845ccf03b-e-cerere.catdai.md.png" data-size="medium" data-align="left" /><p></p><ol start="3"><li><p><strong>Откройте «Другие модули» (Alte module) </strong>→ Заявление о регистрации договоров сдачи недвижимого имущества в аренду физическими лицами</p></li></ol><img src="https://dmobbyzdlhjruqqsgffp.supabase.co/storage/v1/object/public/img/1780642190738-b94d56f542e9-altemodule.catdai.md.png" data-size="medium" data-align="left" /><p></p><ol start="4"><li><p>Нажмите <strong>кнопку</strong> <strong>«Создать» (Creare)</strong> и заполните заявление.</p></li></ol><img src="https://dmobbyzdlhjruqqsgffp.supabase.co/storage/v1/object/public/img/1780642210488-36be1d6072fd-creare-cerere.catdai.md.png" data-size="medium" data-align="left" /><p></p><ol start="5"><li><p>На той же странице ниже загрузите скан договора (можно использовать качественную фотографию) и сохраните.<br />Система предложит подписать договор электронной подписью. Следуйте инструкциям.<br /></p></li><li><p>Дождитесь подтверждения ГНС<br />В подтверждении также указывается <strong>ежемесячная сумма налога</strong> к уплате в леях, рассчитанная системой.<br /></p></li><li><p>Оплатите через MPay на странице: <a target="_blank" rel="noreferrer noopener" href="https://mpay.gov.md/Services/Service/VEN01">https://mpay.gov.md/Services/Service/VEN01</a><br /><br /><u>Готово! </u><strong>Повторяйте оплату ежемесячно до 25-го числа.</strong><br /><br /></p></li></ol><h3><strong>Что делать с договором аренды при заключении, продлении или расторжении? </strong><br /><strong>Читайте </strong><a target="_blank" rel="noreferrer noopener" href="https://catdai.md/ru/noutati/ce-faci-cu-contractul-de-chirie-la-incheiere-prelungire-sau-reziliere"><strong>здесь</strong></a></h3><p><br />Узнайте, за сколько можно сдать вашу квартиру и каким будет доход после уплаты налогов. <a target="_blank" rel="noreferrer noopener" href="https://catdai.md/ru/calculator">Рассчитайте здесь</a>.</p><p></p>'),
  ('NOU - Cauta date cadastrale', 'cd492d769332dc67abc98b15fd38f0eb', 'Новинка - поиск кадастровых данных', '<p>Новинка на CatDai.md 🏠</p><p></p><p>Теперь вы можете искать официальные кадастровые данные по адресу квартиры.</p><p></p><p>Введите точный адрес или кадастровый номер и быстро узнайте:</p><p></p><p>✅ кадастровый номер</p><p>✅ адрес объекта</p><p>✅ площадь квартиры</p><p>✅ этаж квартиры</p><p>✅ находится ли квартира на последнем этаже</p><p>✅ год постройки дома</p><p>✅ количество этажей в доме</p><p>✅ материал стен дома</p><p>✅ состояние дома</p><p>✅ наличие коммуникаций: вода, канализация, газ, электричество</p><p>✅ тип собственности</p><p>✅ оценочную стоимость по кадастру</p><p>✅ отметки</p><p>✅ запреты</p><p>✅ другие вещные права</p><p>Данные получены из официальных источников</p><p></p><p><strong>Бесплатно</strong> в период бета-тестирования.</p><p></p><p>Попробуйте здесь: <a target="_blank" rel="noreferrer noopener" href="https://catdai.md/ru/cadastru">catdai.md/ru/cadastru</a></p>')
) as translation(title, source_hash, title_ru, description_ru)
where post.title = translation.title
  and md5(post.description) = translation.source_hash
  and post.title_ru is null and post.description_ru is null;
