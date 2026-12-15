"""Client tests with a mocked httpx transport — no live API calls."""
import httpx

from app import clients
from tests.conftest import make_mock_client


def _handler(request):
    url = str(request.url)
    if "api.crossref.org" in url:
        return httpx.Response(200, json={
            "message": {"items": [
                {"DOI": "10.1/test", "title": ["Deep Learning Basics"],
                 "author": [{"given": "Ada", "family": "Lovelace"}],
                 "published": {"date-parts": [[2023]]},
                 "container-title": ["AI Journal"],
                 "URL": "https://doi.org/10.1/test",
                 "is-referenced-by-count": 42}]}})
    if "europepmc" in url:
        return httpx.Response(200, json={
            "resultList": {"result": [
                {"doi": "10.2/test", "title": "Cancer Study", "pmid": "1",
                 "pubYear": "2024", "journalTitle": "Med J",
                 "authorString": "Smith J, Doe A", "abstractText": "An abstract.",
                 "citedByCount": 5}]}})
    if "openaire" in url:
        # Real API shape (verified live 2026-11-28): title is a dict with
        # "$" plus "@classid" etc.; pid entries use "@classid"; one record
        # has metadata None and must not crash parsing.
        return httpx.Response(200, json={
            "response": {"results": {"result": [
                {"metadata": {"oaf:entity": {"oaf:result": {
                    "title": {"$": "ML Paper", "@classid": "main title",
                              "@classname": "main title"},
                    "pid": [{"$": "10.3/test", "@classid": "doi",
                             "@classname": "Digital Object Identifier"}],
                    "creator": [{"$": "Lee K"}],
                    "dateofacceptance": "2022-01-01"}}}},
                {"metadata": None}]}}})
    if "openalex" in url:
        return httpx.Response(429, json={"error": "Rate limit exceeded"})
    if "semanticscholar" in url:
        return httpx.Response(429, json={"message": "Too Many Requests"})
    if "api.nsf.gov" in url:
        return httpx.Response(200, json={
            "response": {"award": [
                {"id": "123", "title": "AI Fellowship Award",
                 "awardeeName": "State University", "awardeeCity": "Springfield",
                 "date": "01/01/2025", "fundsObligatedAmt": "100000"}]}})
    if "reporter.nih.gov" in url:
        return httpx.Response(200, json={
            "results": [{"appl_id": 999, "project_title": "Cancer Research Grant",
                         "fiscal_year": 2024, "award_amount": 500000,
                         "organization": {"org_name": "Test University"},
                         "abstract_text": "Studying cancer."}]})
    if "api.grants.gov" in url:
        return httpx.Response(200, json={
            "oppHits": [{"id": "555", "number": "TEST-1", "title": "Research Grant Call",
                         "agency": "Dept of Energy", "openDate": "01/01/2025",
                         "closeDate": "12/31/2026", "oppStatus": "posted"}]})
    if "api.ror.org" in url:
        return httpx.Response(200, json={
            "items": [{"id": "https://ror.org/abc", "names": [{"value": "Oxford University", "types": ["ror_display"]}],
                       "types": ["education"],
                       "locations": [{"geonames_details": {"country_name": "United Kingdom"}}],
                       "links": [{"type": "website", "value": "https://ox.ac.uk"}]}]})
    if "wikidata.org" in url:
        return httpx.Response(200, json={
            "search": [{"id": "Q34433", "label": "University of Oxford",
                        "description": "collegiate research university"}]})
    if "pub.orcid.org/v3.0/search" in url:
        return httpx.Response(200, json={
            "result": [{"orcid-identifier": {"path": "0000-0001-0000-0001"}}]})
    if "pub.orcid.org/v3.0/0000" in url:
        return httpx.Response(200, json={
            "person": {"name": {"given-names": {"value": "Albert"},
                               "family-name": {"value": "Einstein"}}},
            "activities-summary": {"employments": {"employment-summary": [
                {"organization": {"name": "Princeton"}}]}}})
    return httpx.Response(404, json={})


def test_crossref_parses_records():
    c = make_mock_client(_handler)
    items, st = clients.search_crossref("deep learning", client=c)
    assert st["status"] == "ok" and len(items) == 1
    assert items[0]["doi"] == "10.1/test" and items[0]["year"] == 2023
    assert items[0]["citation_count"] == 42


def test_europe_pmc_parses_records():
    c = make_mock_client(_handler)
    items, st = clients.search_europe_pmc("cancer", client=c)
    assert st["status"] == "ok" and items[0]["title"] == "Cancer Study"
    assert items[0]["citation_count"] == 5


def test_openaire_unwraps_dollar_keys():
    c = make_mock_client(_handler)
    items, st = clients.search_openaire("ml", client=c)
    assert st["status"] == "ok" and items[0]["title"] == "ML Paper"
    assert items[0]["doi"] == "10.3/test" and items[0]["year"] == 2022


def test_openaire_real_shape_dict_title_and_missing_metadata():
    """Regression: live OpenAIRE returns title as a multi-key dict and some
    records have metadata None. Titles must come out as strings and the
    record without metadata must not crash parsing."""
    from app.dedupe import is_duplicate_publication, normalize_title
    assert normalize_title({"$": "ML Paper", "@classid": "main title"}) == "ml paper"
    c = make_mock_client(_handler)
    items, st = clients.search_openaire("ml", client=c)
    assert st["status"] == "ok"
    assert all(isinstance(i["title"], str) for i in items)
    # The metadata-None record yields an item with no title; dedupe must
    # not crash on it either.
    assert is_duplicate_publication({"title": {"$": "ML Paper"}, "doi": None, "year": 2022},
                                    [{"title": "ML Paper", "doi": None, "year": 2022}]) is True


def test_openalex_429_is_graceful():
    c = make_mock_client(_handler)
    items, st = clients.search_openalex("ml", client=c)
    assert items == [] and st["status"] == "error" and "429" in st["reason"]


def test_semantic_scholar_429_is_graceful():
    c = make_mock_client(_handler)
    items, st = clients.search_semantic_scholar("ml", client=c)
    assert items == [] and st["status"] == "error" and "429" in st["reason"]


def test_search_publications_aggregates_and_reports_statuses():
    c = make_mock_client(_handler)
    items, statuses = clients.search_publications("learning", 10, client=c)
    assert len(items) == 3  # crossref + europe pmc + openaire
    by_source = {s["source"]: s for s in statuses}
    assert by_source["crossref"]["status"] == "ok"
    assert by_source["openalex"]["status"] == "error"


def test_nsf_parses_awards():
    c = make_mock_client(_handler)
    items, st = clients.search_nsf("ai", client=c)
    assert st["status"] == "ok" and items[0]["external_id"] == "123"
    assert items[0]["source_url"].startswith("https://www.nsf.gov/")


def test_nih_post_parses_projects():
    c = make_mock_client(_handler)
    items, st = clients.search_nih("cancer", client=c)
    assert st["status"] == "ok" and items[0]["title"] == "Cancer Research Grant"


def test_grants_gov_post_parses_hits():
    c = make_mock_client(_handler)
    items, st = clients.search_grants_gov("research", client=c)
    assert st["status"] == "ok" and items[0]["deadline"] == "12/31/2026"


def test_ror_and_wikidata():
    c = make_mock_client(_handler)
    items, st = clients.search_ror("Oxford", client=c)
    assert items[0]["name"] == "Oxford University" and items[0]["country"] == "United Kingdom"
    items, st = clients.search_wikidata("Oxford", client=c)
    assert items[0]["wikidata_id"] == "Q34433"


def test_orcid_search_then_record():
    c = make_mock_client(_handler)
    items, st = clients.search_orcid("given-names:Albert", client=c)
    assert st["status"] == "ok" and items[0]["name"] == "Albert Einstein"
    assert items[0]["affiliation"] == "Princeton"
