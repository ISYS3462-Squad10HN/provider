package squad10.group20.providerproperty.service;

import java.text.Normalizer;
import java.util.*;
import java.util.regex.Pattern;
import squad10.group20.providerproperty.dto.PropertyMessages.Listing;

record FullTextQuery(List<String> phrases, boolean punctuationOnly) {
    private static final Pattern WORD = Pattern.compile("[\\p{L}\\p{M}\\p{N}]+(?:-[\\p{L}\\p{M}\\p{N}]+)*");
    private static final Map<String,String> DICTIONARY = Map.of(
            "free wi-fi","wifi","free wifi","wifi","wi-fi","wifi","wifi","wifi",
            "single bed","twin","single twin bed","twin","twin","twin",
            "tokyo lotus","tokyo lotus","cedar suite","cedar suite","maple view","maple view");

    static FullTextQuery parse(String raw) {
        List<String> words = words(raw == null ? "" : raw);
        return new FullTextQuery(List.copyOf(phrases(words)),raw!=null && !raw.matches("(?U)\\s*") && words.isEmpty());
    }

    private static List<String> words(String text) {
        return WORD.matcher(Normalizer.normalize(text,Normalizer.Form.NFC).toLowerCase(Locale.ROOT)
                        .replace("wi‑fi","wi-fi")).results().map(match -> match.group()).toList();
    }

    private static Set<String> phrases(List<String> words) {
        Set<String> phrases = new LinkedHashSet<>();
        for (int start=0; start<words.size();) {
            int end = Math.min(words.size(),start+3);
            String phrase = String.join(" ",words.subList(start,end));
            while (end>start+1 && !DICTIONARY.containsKey(phrase)) {
                end--;
                phrase = String.join(" ",words.subList(start,end));
            }
            phrases.add(DICTIONARY.getOrDefault(phrase,phrase));
            start = end;
        }
        return phrases;
    }

    Set<String> hits(Listing room) {
        var facts = new HashSet<String>();
        addName(facts,room.providerName());
        addName(facts,room.roomName());
        addName(facts,room.category().replace('_',' '));
        addName(facts,room.roomType().replace('_',' '));
        for (String amenity : room.amenities()) addName(facts,amenity.replace('_',' '));
        facts.retainAll(phrases);
        return facts;
    }

    private static void addName(Set<String> facts, String name) {
        var words = words(name);
        facts.addAll(words);
        facts.addAll(phrases(words));
    }
}
