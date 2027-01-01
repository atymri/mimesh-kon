using System.Text.RegularExpressions;
using MimeshKon.Api.Rooms;
using Xunit;

namespace MimeshKon.Tests;

// «بازی سریع»: بازیکن‌ها یکی‌یکی وارد می‌شوند، آماده می‌شوند و بازی خودکار جلو می‌رود.
public class QuickTests
{
    private static PlayerIdentity Me() => new("me-user", "امیرمهدی", "atymri", null);

    [Fact]
    public void QuickPlay_PlayersJoinOneByOneWithNaturalIds()
    {
        var rooms = new RoomService(() => "7777", null, _ => 0);
        var started = rooms.QuickPlay("me", Me());
        Assert.True(started.Ok, started.Error);
        Assert.True(started.State!.Quick);
        Assert.Equal(RoomPhases.Searching, started.State.Phase);
        Assert.Single(started.State.Players);

        var counts = new List<int>();
        for (var i = 0; i < 12 && rooms.StateForPlayer("me")!.Phase == RoomPhases.Searching; i++)
        {
            Assert.True(rooms.QuickStep("7777"));
            counts.Add(rooms.StateForPlayer("me")!.Players.Count);
        }
        // ورود پلکانی است، نه یک‌جا.
        Assert.Equal(counts.OrderBy(c => c), counts);
        Assert.True(counts.Count >= 3);
        var lobby = rooms.StateForPlayer("me")!;
        Assert.Equal(RoomPhases.Lobby, lobby.Phase);
        Assert.InRange(lobby.Players.Count, 4, 6);
        // آیدی‌ها طبیعی‌اند: اسم و عدد و حروف بزرگ و کوچک، یکدست نیستند.
        var others = lobby.Players.Where(p => p.Id != "me").ToList();
        Assert.All(others, p => Assert.Matches(new Regex("^[A-Za-z0-9._]+$"), p.Username));
        Assert.Contains(others, p => p.Username.Any(char.IsDigit));
        Assert.Contains(others, p => p.Username.Any(char.IsUpper));
        Assert.All(others, p => Assert.True(p.AvatarUrl is null || p.AvatarUrl.StartsWith("/assets/profile/")));
        Assert.Equal(others.Count, others.Select(p => p.Username).Distinct().Count());
        // اتاق سریع با کد قابل ورود نیست.
        Assert.False(rooms.JoinRoom("x", "7777", new PlayerIdentity("x-user", "x", "x", null)).Ok);
    }

    [Fact]
    public void QuickPlay_FullGameRunsItselfAndPlayAgainRestarts()
    {
        var now = DateTimeOffset.UtcNow;
        var rooms = new RoomService(() => "7777", () => now, max => max - 1);
        rooms.QuickPlay("me", Me());
        var sentences = new HashSet<string>();
        var handsByRound = new Dictionary<int, List<int>>();
        var judgesByRound = new Dictionary<int, string>();
        List<string>? joinOrder = null;
        var guard = 0;
        while (rooms.StateForPlayer("me")!.Phase != RoomPhases.Ended && guard++ < 500)
        {
            var state = rooms.StateForPlayer("me")!;
            if (state.Phase == RoomPhases.Writing && !judgesByRound.ContainsKey(state.Round))
            {
                judgesByRound[state.Round] = state.JudgeId!;
                joinOrder ??= state.Players.Select(p => p.Id).ToList();
                if (state.JudgeId != "me")
                    handsByRound[state.Round] = state.MyHand.ToList();
                else
                    Assert.Empty(state.MyHand); // قاضی این راند کارت ندارد
            }
            if (state.Phase == RoomPhases.Writing && state.JudgeId == "me")
            {
                // قاضی انسانی خودش جمله می‌نویسد؛ مدیر بازی جمله آماده نمی‌دهد.
                Assert.False(rooms.QuickStep("7777"));
                Assert.Equal(RoomPhases.Writing, rooms.StateForPlayer("me")!.Phase);
                Assert.True(rooms.SubmitSentence("me", $"جملهٔ خودم برای راند {state.Round}").Ok);
            }
            else if (state.Phase == RoomPhases.Submit && state.JudgeId != "me"
                     && !state.Submitted.Contains("me"))
                Assert.True(rooms.SubmitCard("me", state.MyHand[0]).Ok);
            else if (state.Phase == RoomPhases.Judging && state.JudgeId == "me")
                Assert.True(rooms.PickWinner("me", 0).Ok);
            else if (state.Phase == RoomPhases.Result)
            {
                now += TimeSpan.FromSeconds(5);
                rooms.QuickStep("7777");
            }
            else
            {
                if (state.Phase == RoomPhases.Submit && !string.IsNullOrEmpty(state.Sentence))
                    sentences.Add(state.Sentence);
                rooms.QuickStep("7777");
            }
        }
        var ended = rooms.StateForPlayer("me")!;
        Assert.Equal(RoomPhases.Ended, ended.Phase);
        Assert.Equal(GameData.Rounds, ended.Players.Sum(p => p.Score));
        // جمله‌های بازیکن‌های خودکار متنوع‌اند و تکرار نمی‌شوند.
        Assert.True(sentences.Count >= 3, string.Join(" | ", sentences));
        // قاضی در بازی سریع هم نوبتی به ترتیب ورود می‌چرخد.
        Assert.Equal(GameData.Rounds, judgesByRound.Count);
        var firstJudgeAt = joinOrder!.IndexOf(judgesByRound[1]);
        for (var round = 1; round <= GameData.Rounds; round++)
            Assert.Equal(joinOrder[(firstJudgeAt + round - 1) % joinOrder.Count],
                judgesByRound[round]);
        // در بازی سریع هم هر راندِ غیرقاضی دست تازهٔ ۱۰ کارته است و کارت قبلی برنمی‌گردد.
        Assert.Equal(GameData.Rounds - judgesByRound.Values.Count(j => j == "me"),
            handsByRound.Count);
        Assert.All(handsByRound.Values, hand =>
        {
            Assert.Equal(GameData.HandSize, hand.Count);
            Assert.Equal(hand.Count, hand.Distinct().Count());
        });
        Assert.Equal(handsByRound.Count * GameData.HandSize,
            handsByRound.Values.SelectMany(h => h).Distinct().Count());

        var again = rooms.PlayAgain("me");
        Assert.True(again.Ok, again.Error);
        Assert.Equal(RoomPhases.Lobby, again.State!.Phase);
        // آماده‌شدن و شروع دوباره خودکار است.
        guard = 0;
        while (rooms.StateForPlayer("me")!.Phase == RoomPhases.Lobby && guard++ < 20)
            rooms.QuickStep("7777");
        Assert.Equal(RoomPhases.Writing, rooms.StateForPlayer("me")!.Phase);
    }

    [Fact]
    public void QuickPlay_HumanJudgeWritesOwnSentenceAndBotJudgeBringsReadyOne()
    {
        // nextInt همیشه اولین گزینه است؛ قاضی راند اول خود کاربر می‌شود.
        var rooms = new RoomService(() => "7777", null, _ => 0);
        rooms.QuickPlay("me", Me());
        var guard = 0;
        while (rooms.StateForPlayer("me")!.Phase != RoomPhases.Writing && guard++ < 50)
            Assert.True(rooms.QuickStep("7777"));

        var writing = rooms.StateForPlayer("me")!;
        Assert.Equal("me", writing.JudgeId);
        Assert.Equal(SentenceModes.Players, writing.SentenceMode);
        Assert.Equal("", writing.Sentence);
        // مدیر بازی سریع حق ندارد برای قاضی انسانی جمله آماده بیاورد.
        Assert.False(rooms.QuickStep("7777"));
        Assert.Equal(RoomPhases.Writing, rooms.StateForPlayer("me")!.Phase);
        Assert.Equal("", rooms.StateForPlayer("me")!.Sentence);

        var submitted = rooms.SubmitSentence("me", "جمله‌ای که خودم نوشتم");
        Assert.True(submitted.Ok, submitted.Error);
        Assert.Equal(RoomPhases.Submit, submitted.State!.Phase);
        Assert.Equal("جمله‌ای که خودم نوشتم", submitted.State.Sentence);
        guard = 0;
        while (rooms.StateForPlayer("me")!.Phase != RoomPhases.Judging && guard++ < 20)
            Assert.True(rooms.QuickStep("7777"));
        Assert.Equal("جمله‌ای که خودم نوشتم", rooms.StateForPlayer("me")!.Sentence);

        // وقتی قاضی بازیکن خودکار است، جملهٔ آماده می‌آورد تا بازی نخوابد.
        var botRooms = new RoomService(() => "7777", null, max => max - 1);
        botRooms.QuickPlay("me", Me());
        guard = 0;
        while (botRooms.StateForPlayer("me")!.Phase != RoomPhases.Writing && guard++ < 50)
            Assert.True(botRooms.QuickStep("7777"));
        Assert.NotEqual("me", botRooms.StateForPlayer("me")!.JudgeId);
        Assert.True(botRooms.QuickStep("7777"));
        var botSentence = botRooms.StateForPlayer("me")!;
        Assert.Equal(RoomPhases.Submit, botSentence.Phase);
        Assert.Contains(botSentence.Sentence, QuickData.Sentences);
    }

    [Fact]
    public void QuickPlay_LeavingEndsRoomAndSentencesAreVaried()
    {
        var rooms = new RoomService(() => "7777", null, _ => 0);
        rooms.QuickPlay("me", Me());
        rooms.QuickStep("7777");
        var (code, alive) = rooms.RemovePlayer("me");
        Assert.Equal("7777", code);
        Assert.False(alive);
        Assert.Null(rooms.StateForPlayer("me"));
        Assert.False(rooms.IsQuickRoom("7777"));

        Assert.Equal(300, QuickData.Sentences.Length);
        Assert.Equal(QuickData.Sentences.Length, QuickData.Sentences.Distinct().Count());
        Assert.All(QuickData.Sentences, sentence =>
        {
            Assert.False(string.IsNullOrWhiteSpace(sentence));
            Assert.Equal(sentence.Trim(), sentence);
            Assert.DoesNotContain("  ", sentence);
            Assert.True(sentence.Length <= GameData.MaxSentenceLength);
        });
        Assert.True(QuickData.Personas.Length >= 25);
    }
[Fact]
    public void QuickPlay_ResultIsNotSkippedAndStatesAreSequenced()
    {
        var now = DateTimeOffset.UtcNow;
        // nextInt همیشه اولین گزینه است؛ قاضی خود کاربر می‌شود تا انتخاب سریع او را بسنجیم.
        var rooms = new RoomService(() => "7777", () => now, _ => 0);
        var seqs = new List<long> { rooms.QuickPlay("me", Me()).State!.Seq };
        var guard = 0;
        while (rooms.StateForPlayer("me")!.Phase != RoomPhases.Judging && guard++ < 200)
        {
            var state = rooms.StateForPlayer("me")!;
            seqs.Add(state.Seq);
            if (state.Phase == RoomPhases.Writing && state.JudgeId == "me")
            {
                Assert.False(rooms.QuickStep("7777"));
                Assert.True(rooms.SubmitSentence("me", "جملهٔ خودم").Ok);
            }
            else
                rooms.QuickStep("7777");
        }
        Assert.Equal(RoomPhases.Judging, rooms.StateForPlayer("me")!.Phase);
        var snapshotBeforePick = rooms.QuickSnapshot("7777");
        Assert.True(rooms.PickWinner("me", 0).Ok);
        // مدیر خوابیده با عکس قدیمی بیدار می‌شود؛ عکس عوض شده، پس قدمش اجرا نمی‌شود.
        Assert.NotEqual(snapshotBeforePick, rooms.QuickSnapshot("7777"));
        Assert.Equal(RoomPhases.Result, rooms.StateForPlayer("me")!.Phase);
        // حتی قدم مستقیم هم نتیجه را قبل از چهار ثانیه رد نمی‌کند.
        Assert.False(rooms.QuickStep("7777"));
        Assert.Equal(RoomPhases.Result, rooms.StateForPlayer("me")!.Phase);
        now += TimeSpan.FromSeconds(4.1);
        Assert.True(rooms.QuickStep("7777"));
        Assert.NotEqual(RoomPhases.Result, rooms.StateForPlayer("me")!.Phase);
        // شمارهٔ وضعیت‌ها همیشه جلو می‌رود تا پیام قدیمی شناخته شود.
        seqs.Add(rooms.StateForPlayer("me")!.Seq);
        Assert.Equal(seqs.OrderBy(x => x), seqs);
        Assert.Equal(seqs.Count, seqs.Distinct().Count());
    }
    [Fact]
    public void QuickPlay_BotsLookLikeHumansInPayload()
    {
        var rooms = new RoomService(() => "7777", nextInt: max => 0);
        rooms.QuickPlay("me", Me());
        for (var i = 0; i < 6; i++) rooms.QuickStep("7777");
        var state = rooms.StateForPlayer("me")!;
        foreach (var bot in state.Players.Where(p => p.Id != "me"))
        {
            // شناسه هم‌قالب شناسهٔ اتصال است و عکس فقط از میم‌های پروفایل یا هیچ.
            Assert.Matches("^[A-Za-z0-9_-]{22}$", bot.Id);
            Assert.True(bot.AvatarUrl is null
                || bot.AvatarUrl.StartsWith("/assets/profile/"));
        }
    }
}
