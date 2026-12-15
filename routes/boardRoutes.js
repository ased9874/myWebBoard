// express module 불러오기
const express = require('express');
// 라우터 생성
const router = express.Router();

// 로그인 여부 확인
router.use((req, res, next) => {
    if(!req.session.userid) {
        return res.redirect('/users/login');
    }
    next();
});


// 라우팅 설정
router.route('/write')
.get((req,res)=>{
    // 로그인한 사용자 아이디 전달
    res.render('write', {userid : req.session.userid});
})
.post(async(req, res)=>{
    // 세션에서 사용자 아이디 가져오기
    const userid = req.session.userid;

    // post data 가져오기
    const {title, content} = req.body;
    if(!userid || !title|| !content) {
        return res.status(400).send('필수값이 입력되지 않았습니다.');
    }
    //mysql 연결 불러오기
    let dbConn = require('../db/dbConnect');
    // 글 등록
    try{
        let sql = `insert into board values(NULL, '${userid}', '${title}', '${content}',0, NOW(),'')`;
        let [results] = await dbConn.query(sql);
        console.log('글쓰기 성공:', results);
        // 글 등록 후 목록으로 이동
    return res.redirect('/board/list');
    } catch(err) {
    console.error('쿼리 실행 오류:', err);
    console.error('오류 코드:', err.code);
    console.error('오류 메시지:', err.sqlMessage);

    return res.status(400).send('쿼리 실행 오류');
    };
});


router.route('/list{/*page}') //선택적 파라미터로 page값 받기
.get(async (req, res) => {
    let page = req.params.page || 0; // page 가 없으면 0
    // db 연결 
    let dbConn = require('../db/dbConnect')
    
    // 검색어 가져오기
    let keyword = String(req.query.keyword || '').trim();

    // 검색 조건
    let condition = '';

    if(keyword) {
        condition = `where title like ${dbConn.escape('%' + keyword + '%')}`;
    }
    //전체 글의 수 확인
    let totalCount = 0; // 전체 글 수
    let pageCount = 5; //페이지당 글 수
    let totalPage = 0; // 전체 페이지 수
    let offset = 0;  // 페이지의 첫 글의 위치
    try{
        let sql = `select count(*) as cnt from board ${condition}`;// 전체 레코드 수 조회
        let [results] = await dbConn.query(sql);
        totalCount = results[0].cnt;
        totalPage = Math.ceil(totalCount/pageCount) //페이지는 올림해야 함. ceil = 올림
        // 게시글이 없을 경우 기본 1페이지 설정
        if(totalPage == 0) totalPage = 1;

        if (page <0) page =0;
        if (page >= totalPage) page = totalPage -1;
        offset = page * pageCount;
    } catch (err) {
        console.error('전체 글 개수 조회 오류:',err)
        return res.status(400).send('게시판 목록 조회 오류');
    }
    //해당 페이지의 글 목록 조회
    try{
        let sql = `select idx, userid, title, reg_date, hit from board ${condition} order by idx desc limit ${offset}, ${pageCount}`;
        let [rows] = await dbConn.query(sql)
        
        // 조회수 상위 5개 게시글 조회
        let rankSql = `select idx, title, hit from board order by hit desc, idx desc limit 5`;
        let [ranking] = await dbConn.query(rankSql);

        return res.render('list', {rows : rows, page : page,totalPage : totalPage,name : req.session.name, ranking : ranking, keyword : keyword});
    } catch (err) {
        console.error(`${page} 페이지 글목록 조회 오류:`, err);
        return res.status(400).send('게시판 목록 조회 오류')
    }
})

// 글 보기
router.route('/view/:idx{/:page}')
.get(async (req,res)=>{
    // 글 번호와 페이지 번호 받기
    let idx = Number(req.params.idx);
    let page = Number(req.params.page) || 0;

    // 로그인한 사용자 아이디 가져오기
    let userid = req.session.userid;

    // db 연결
    let dbConn = require('../db/dbConnect');

    function nl2br(str) {
        if(typeof str != 'string') return str;
        return str.replace(/\n/g, '<br>');
    }

    try{
        // 작성자가 아닌 경우 조회수 증가
        let sql = `update board set hit = hit + 1 where idx = ${idx} and userid != ${dbConn.escape(userid)}`;
        
        // 현재 시간
        let now = Date.now();

        // 조회 기록이 없으면 생성
        if(!req.session.viewTime) {
            req.session.viewTime = {};
        }

        // 마지막 조회 시간
        let lastTime = req.session.viewTime[idx] || 0;

        // 10분이 지난 경우 조회수 증가
        if(now - lastTime >= 1000 * 60 * 10) {
            let [results] = await dbConn.query(sql);

            if(results.affectedRows > 0) {
                req.session.viewTime[idx] = now;
            }
        }
        

        // 글 조회
        sql = `select * from board where idx = ${idx}`;
        let [rows] = await dbConn.query(sql);

        if(rows.length == 0) {
            return res.status(400).send('글이 존재하지 않습니다.');
        }

        // 개행 처리
        rows[0].content = nl2br(rows[0].content);

        return res.render('view', {
            row : rows[0],
            page : page,
            userid : userid,
            keyword : req.query.keyword || ''
        });

    } catch(err) {
        console.error(`${idx} 번호글 조회 오류:`, err);
        return res.status(400).send('글 조회 오류');
    }
})

//글 수정
router.route('/edit/:idx')
.get(async (req,res)=>{
    
    let idx = Number(req.params.idx);
    let userid = req.session.userid;

    //db 연결
    let dbConn = require('../db/dbConnect');

    try{
        let sql = `select * from board where idx = ${idx} and userid = ${dbConn.escape(userid)}`;
        let [rows] = await dbConn.query(sql);
        if(rows.length == 0) {
            return res.status(403).send('글이 없거나 수정 권한이 없습니다.');
        }

        return res.render('edit', {row : rows[0]});
    } catch(err) {
        console.error(`${idx} 번호글 조회 오류:`, err)
        res.status(400).send('글 조회 오류')
    }
})
.post( async (req, res)=>{
    let idx = Number(req.params.idx);
    // 세션에서 사용자 아이디 가져오기
    let userid = req.session.userid;

    // post 데이터 가져오기
    let {title, content} = req.body;
    if (!userid || !title || !content) {
        return res.status(400).send('필수값이 입력되지 않았습니다.')
    }
    // db 연결
    let dbConn = require('../db/dbConnect');

    try{
        //글 수정 쿼리
        let sql = `update board
           set title = ${dbConn.escape(title)}, content = ${dbConn.escape(content)}
           where idx = ${idx} and userid = ${dbConn.escape(userid)}`;
        let [results] = await dbConn.query(sql);
        
        if(results.affectedRows == 0) {
            return res.status(403).send('글이 없거나 수정 권한이 없습니다.');
        }

        // 글 수정 후 목록으로 이동
        return res.redirect('/board/list');
    } catch(err) {
        console.error('update 쿼리 오류', err);
        return res.render('edit_res', {error:true});
    }

});


//글 삭제
router.route('/del/:idx')
.get(async (req, res)=>{
    let idx = Number(req.params.idx);
    let userid = req.session.userid;

    // db 연결
    let dbConn = require('../db/dbConnect');

    try{
        let sql = `select * from board where idx = ${idx}`;
        let [rows] = await dbConn.query(sql);

        if(rows.length == 0) {
            return res.status(400).send('글이 존재하지 않습니다.');
        }

        // 작성자 확인
        if(rows[0].userid != userid) {
            return res.status(403).send('삭제 권한이 없습니다.');
        }

        return res.render('del', {idx:idx});
    } catch(err) {
        console.error('글 조회 오류:', err);
        return res.status(400).send('글 조회 오류');
    }
})
.post(async (req, res)=>{
    let idx = req.params.idx;
    //db 연결
    let dbConn = require('../db/dbConnect');
    try{
        let userid = req.session.userid;

        let sql = `delete from board where idx = ${Number(idx)} and userid = ${dbConn.escape(userid)}`;
        let [results] = await dbConn.query(sql);

        if(results.affectedRows == 0) {
            return res.status(403).send('글이 없거나 삭제 권한이 없습니다.');
        }

        // 글 삭제 후 목록으로 이동
        return res.redirect('/board/list');
    } catch(err) {
        console.error('delete 쿼리 오류', err);
        return res.render('del_res', {error:true});
    }

})


// 모듈 내보내기
module.exports = router;